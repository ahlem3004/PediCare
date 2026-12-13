/* ==========================================================================
   PediCare — api.js
   Couche cliente Fetch de l'API REST (backend Node/Express + PostgreSQL).

   Principes :
   - Toutes les requêtes sont relatives (`/api/v1/...`) : le frontend est servi
     par le même serveur Express, les cookies de session voyagent en HTTP-only.
   - Aucune donnée d'authentification n'est stockée en JavaScript : l'identité
     vient exclusivement de `GET /auth/me` (session serveur).
   - Les erreurs de l'API sont converties en exceptions typées pour que
     l'interface affiche le vrai message renvoyé par le serveur.
   ========================================================================== */
PC.api = (() => {
  const BASE = "/api/v1";
  let requestCounter = 0;
  /**
   * État de la dernière requête : `true` si le serveur a répondu (même par une
   * erreur métier), `false` en cas d'échec réseau, `null` avant tout appel.
   */
  let onlineState = null;
  const isOnline = () => onlineState;

  class ApiError extends Error {
    constructor(status, payload, path) {
      super((payload && payload.message) || `Erreur réseau (${status})`);
      this.name = "ApiError";
      this.status = status;
      this.code = (payload && payload.code) || "NETWORK_ERROR";
      this.details = (payload && payload.details) || null;
      this.path = path;
      this.requestId = (payload && payload.requestId) || null;
    }

    /** Champ fautif quand l'API renvoie une liste de validations. */
    field(name) {
      if (!Array.isArray(this.details)) return null;
      const found = this.details.find((item) => item.field === name);
      return found ? found.message : null;
    }
  }

  /** Le backend renvoie { error: { code, message, details } }. */
  const toError = (status, body, path) => {
    const payload = body && body.error ? { ...body.error, requestId: body.requestId } : body;
    return new ApiError(status, payload || {}, path);
  };

  async function request(method, path, { body, query, signal, timeout = 15000 } = {}) {
    const url = new URL(`${BASE}${path}`, window.location.origin);
    if (query) {
      Object.entries(query).forEach(([key, value]) => {
        if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", () => controller.abort(), { once: true });
    }

    requestCounter += 1;
    const headers = { Accept: "application/json", "X-Request-Id": `web-${Date.now()}-${requestCounter}` };
    if (body !== undefined) headers["Content-Type"] = "application/json";

    let response;
    try {
      response = await fetch(url.toString(), {
        method,
        headers,
        credentials: "same-origin",
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
    } catch (error) {
      clearTimeout(timer);
      onlineState = false;
      if (error.name === "AbortError") {
        throw new ApiError(0, { code: "TIMEOUT", message: "Le serveur met trop de temps à répondre. Réessayez." }, path);
      }
      throw new ApiError(0, {
        code: "OFFLINE",
        message: "Serveur PediCare injoignable. Vérifiez que le backend est démarré (npm start dans backend/)."
      }, path);
    }
    clearTimeout(timer);
    onlineState = true;

    if (response.status === 204) return null;

    const text = await response.text();
    let payload = null;
    if (text) {
      try { payload = JSON.parse(text); } catch (e) { payload = { raw: text }; }
    }

    if (!response.ok) throw toError(response.status, payload, path);
    return payload;
  }

  const get = (path, options) => request("GET", path, options);
  const post = (path, body, options = {}) => request("POST", path, { ...options, body });
  const patch = (path, body, options = {}) => request("PATCH", path, { ...options, body });
  const put = (path, body, options = {}) => request("PUT", path, { ...options, body });
  const del = (path, options) => request("DELETE", path, options);

  /* ------------------------------ Domaines ------------------------------ */
  const auth = {
    login: (email, password) => post("/auth/login", { email, password }),
    logout: () => post("/auth/logout"),
    register: (payload) => post("/auth/register", payload),
    me: () => get("/auth/me"),
    updateProfile: (patchBody) => patch("/auth/me", patchBody),
    changePassword: (currentPassword, newPassword) => post("/auth/password", { currentPassword, newPassword }),
    requestVerification: (channel) => post("/auth/contact-verification", { channel }),
    confirmVerification: (code) => post("/auth/contact-verification/confirm", { code })
  };

  const directory = {
    list: (query) => get("/pediatricians", { query }),
    profile: (id) => get(`/pediatricians/${id}`),
    facets: () => get("/pediatricians/facets"),
    agenda: (id, query) => get(`/pediatricians/${id}/agenda`, { query }),
    availability: (id, date) => get(`/pediatricians/${id}/availability`, { query: { date } }),
    evaluations: (id, query) => get(`/pediatricians/${id}/evaluations`, { query }),
    updateMe: (payload) => patch("/pediatricians/me", payload)
  };

  const appointments = {
    list: (query) => get("/appointments", { query }),
    detail: (id) => get(`/appointments/${id}`),
    create: (payload) => post("/appointments", payload),
    cancel: (id, reason) => post(`/appointments/${id}/cancel`, { reason }),
    reschedule: (id, payload) => patch(`/appointments/${id}/reschedule`, payload),
    changeStatus: (id, status, reason) => patch(`/appointments/${id}/status`, { status, reason }),
    day: (date) => get("/appointments/day", { query: { date } }),
    evaluate: (id, payload) => post(`/appointments/${id}/evaluation`, payload)
  };

  const children = {
    list: () => get("/children"),
    create: (payload) => post("/children", payload),
    update: (id, payload) => patch(`/children/${id}`, payload),
    remove: (id) => del(`/children/${id}`)
  };

  const planning = {
    agenda: (doctorId, query) => get(doctorId ? `/planning/agenda/${doctorId}` : "/planning/agenda", { query }),
    schedules: (doctorId) => get(doctorId ? `/planning/schedules/${doctorId}` : "/planning/schedules"),
    updateDay: (weekday, payload, doctorId) => put(
      doctorId ? `/planning/schedules/${doctorId}/${weekday}` : `/planning/schedules/${weekday}`, payload
    ),
    addSlot: (payload) => post("/planning/slots", payload),
    removeSlot: (slotId) => del(`/planning/slots/${slotId}`),
    generate: (days) => post("/planning/generate", { days })
  };

  const notifications = {
    list: (query) => get("/notifications", { query }),
    unread: () => get("/notifications/unread-count"),
    markRead: (id) => patch(`/notifications/${id}/read`, {}),
    markAllRead: () => patch("/notifications/read-all", {}),
    remove: (id) => del(`/notifications/${id}`)
  };

  const me = {
    summary: () => get("/me/summary"),
    evaluations: () => get("/me/evaluations")
  };

  const evaluation = {
    forDoctor: (id, query) => get(`/pediatricians/${id}/evaluations`, { query }),
    create: (appointmentId, payload) => post(`/appointments/${appointmentId}/evaluation`, payload)
  };

  const admin = {
    dashboard: () => get("/admin/dashboard"),
    users: (query) => get("/admin/users", { query }),
    pending: (query) => get("/admin/pediatricians/pending", { query }),
    validate: (id, payload) => post(`/admin/pediatricians/${id}/validate`, payload || {}),
    reject: (id, reason) => post(`/admin/pediatricians/${id}/reject`, { reason }),
    suspend: (id, reason) => post(`/admin/users/${id}/suspend`, { reason }),
    reactivate: (id) => post(`/admin/users/${id}/reactivate`, {}),
    activity: (query) => get("/admin/activity", { query }),
    messages: (query) => get("/admin/messages", { query }),
    messagesUnread: () => get("/admin/messages/unread-count"),
    readMessage: (id) => patch(`/admin/messages/${id}/read`, {})
  };

  const patients = {
    list: () => get("/patients")
  };

  const contact = {
    send: (payload) => post("/contact", payload)
  };

  const health = () => get("/health");

  /** Test explicite de disponibilité (utilisé par l'écran de démarrage). */
  const probe = async () => {
    try {
      await get("/health", { timeout: 6000 });
      return true;
    } catch (_error) {
      return false;
    }
  };

  return {
    BASE, ApiError, request, get, post, patch, put, del,
    auth, directory, appointments, children, planning, notifications,
    me, evaluation, admin, patients, contact, health, probe, isOnline
  };
})();
