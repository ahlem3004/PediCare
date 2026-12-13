/* ==========================================================================
   PediCare — api-hydration.js
   Passerelle entre l'API REST et les services synchrones existants.

   Le frontend a été écrit autour de dépôts synchrones (localStorage). Plutôt
   que de réécrire 7 000 lignes d'interface, on conserve ce contrat :
     - au démarrage, les dépôts sont *hydratés* avec les données du serveur ;
     - chaque écriture passe par l'API puis met à jour le dépôt local ;
     - la session locale (`pedicare_session_v1`) ne contient plus qu'un cache
       de l'utilisateur affiché : la vérité reste le cookie HTTP-only serveur.

   Si `/api/v1/health` ne répond pas, la couche bascule en mode dégradé
   explicite et l'interface prévient l'utilisateur qu'aucune donnée n'est
   persistée (aucune fausse réussite).
   ========================================================================== */
PC.apiBridge = (() => {
  const COLLECTIONS = ["users", "children", "slots", "appointments", "evaluations", "notifications", "messages"];
  const state = {
    ready: false,
    online: false,
    error: null,
    user: null,
    lastSync: null,
    pending: 0,
    hydratedFor: null
  };

  const repos = () => PC.db.repos;

  /* --------------------------- Conversions --------------------------- */

  /** Utilisateur API → enregistrement attendu par les services/entités. */
  function userToRecord(api) {
    if (!api) return null;
    const record = {
      id: api.id,
      role: (api.role || "").toLowerCase(),
      firstName: api.firstName,
      lastName: api.lastName,
      email: api.email,
      phone: api.phone || "",
      address: api.address || "",
      photo: api.photo || "",
      status: api.status ? api.status.toLowerCase() : "active",
      createdAt: api.createdAt,
      lastLoginAt: api.lastLoginAt,
      notifyEmail: api.notifyEmail !== false,
      notifySms: api.notifySms === true,
      generated: true
    };
    if (api.role === "PARENT") record.childrenIds = [];
    if (api.role === "PEDIATRE" && api.pediatrician) {
      const ped = api.pediatrician;
      Object.assign(record, {
        specialty: ped.specialty,
        clinic: ped.clinic,
        district: ped.district,
        experience: ped.experienceYears != null ? ped.experienceYears : ped.experience,
        fee: ped.fee,
        inas: ped.inas,
        hours: ped.hours,
        bio: ped.bio,
        languages: ped.languages,
        validationStatus: (ped.validationStatus || "pending").toLowerCase(),
        visible: ped.visible,
        shift: ped.shift || "morning",
        schedules: ped.schedules || []
      });
    }
    if (api.role === "SECRETAIRE" && api.secretary) record.pediatreId = api.secretary.pediatreId;
    return record;
  }

  function appointmentToRecord(api) {
    if (!api) return null;
    return {
      id: api.id,
      code: api.code,
      parentId: api.parentId || "",
      enfantId: api.enfantId || "",
      pediatreId: api.pediatreId,
      secretaireId: api.secretaireId || null,
      date: api.date,
      heure: api.heure,
      motif: api.motif,
      status: api.status,
      source: api.source,
      childName: api.childName,
      parentName: api.parentName,
      docteurName: api.docteurName,
      clinic: api.clinic,
      phone: api.phone || "",
      fee: api.fee,
      cancelReason: api.cancelReason || null,
      completedAt: api.completedAt || null,
      createdAt: api.createdAt,
      updatedAt: api.updatedAt,
      hasEvaluation: Boolean(api.hasEvaluation)
    };
  }

  function childToRecord(api) {
    if (!api) return null;
    return {
      id: api.id,
      parentId: api.parentId,
      firstName: api.firstName,
      lastName: api.lastName,
      birthDate: api.birthDate,
      sex: api.sex,
      weight: api.weight || "",
      bloodType: api.bloodType || "",
      notes: api.notes || "",
      createdAt: api.createdAt
    };
  }

  function evaluationToRecord(api) {
    if (!api) return null;
    return {
      id: api.id,
      parentId: api.parentId || "",
      parentName: api.parentName,
      pediatreId: api.pediatreId,
      rendezVousId: api.rendezVousId,
      note: api.note,
      commentaire: api.commentaire,
      date: api.date
    };
  }

  function notificationToRecord(api) {
    if (!api) return null;
    return {
      id: api.id,
      userId: api.userId,
      type: (api.type || "INFO").toLowerCase(),
      title: api.title,
      message: api.message,
      read: Boolean(api.read),
      createdAt: api.createdAt
    };
  }

  /* --------------------------- Écritures locales -------------------------- */

  function replaceCollection(name, records) {
    PC.db.connection.write({
      ...(PC.db.snapshot() || {}),
      [name]: records,
      hydratedAt: new Date().toISOString()
    });
    PC.db.bus.emit(`${name}:change`, records);
  }

  function upsertLocal(name, record) {
    if (!record || !record.id) return record;
    const repo = repos()[name];
    if (!repo) return record;
    return repo.find(record.id) ? repo.update(record.id, record) : repo.insert(record);
  }

  function removeLocal(name, id) {
    const repo = repos()[name];
    if (repo) repo.remove(id);
  }

  /** Sérialise une opération d'écriture : évite les courses entre actions UI. */
  let queue = Promise.resolve();
  function enqueue(task) {
    state.pending += 1;
    const run = queue.then(task).finally(() => { state.pending -= 1; });
    queue = run.catch(() => {});
    return run;
  }

  /* ------------------------------ Session ------------------------------- */

  function storeSession(user) {
    if (user) {
      localStorage.setItem(PC.config.sessionKey, JSON.stringify({
        userId: user.id, role: (user.role || "").toLowerCase(), loggedInAt: new Date().toISOString()
      }));
    } else {
      localStorage.removeItem(PC.config.sessionKey);
    }
  }

  /** Charge l'utilisateur connecté (cookie serveur) et hydrate son périmètre. */
  async function loadSession() {
    try {
      const { data } = await PC.api.auth.me();
      state.user = userToRecord(data.user);
      storeSession(state.user);
      PC.db.bus.emit("auth:hydrated", state.user);
      return state.user;
    } catch (error) {
      if (error.status === 401) {
        state.user = null;
        storeSession(null);
        return null;
      }
      throw error;
    }
  }

  async function login(email, password) {
    const { data } = await PC.api.auth.login(email, password);
    state.user = userToRecord(data.user);
    storeSession(state.user);
    await hydrate();
    PC.db.bus.emit("auth:login", state.user);
    return state.user;
  }

  async function logout() {
    try { await PC.api.auth.logout(); } catch (error) { /* session peut déjà être expirée */ }
    state.user = null;
    state.hydratedFor = null;
    storeSession(null);
    PC.db.bus.emit("auth:logout", null);
  }

  /* ----------------------------- Hydratation ----------------------------- */

  async function hydrateUsers(role) {
    // Un administrateur voit l'annuaire complet ; un visiteur, les cabinets validés.
    if (role === "admin") {
      const { data } = await PC.api.admin.users({ pageSize: 100 });
      const records = data.map(userToRecord);
      const self = state.user;
      if (self && !records.some((r) => r.id === self.id)) records.push(self);
      replaceCollection("users", records);
      return records;
    }

    const seen = new Map();
    if (state.user) seen.set(state.user.id, state.user);

    // Annuaire public paginé (12 par page) — on charge les 4 premières pages.
    for (let page = 1; page <= 4; page += 1) {
      // eslint-disable-next-line no-await-in-loop
      const { data, pagination } = await PC.api.directory.list({ page, pageSize: 12 });
      data.forEach((doctor) => {
        const record = userToRecord({
          id: doctor.id,
          role: "PEDIATRE",
          firstName: doctor.firstName,
          lastName: doctor.lastName,
          phone: doctor.phone,
          photo: doctor.photo,
          status: "ACTIVE",
          createdAt: new Date().toISOString(),
          pediatrician: {
            specialty: doctor.specialty,
            clinic: doctor.clinic,
            district: doctor.district,
            experienceYears: doctor.experience,
            fee: doctor.fee,
            hours: doctor.hours,
            bio: doctor.bio,
            languages: doctor.languages,
            validationStatus: doctor.validationStatus,
            visible: doctor.visible
          },
          hasProfile: true
        });
        record.generated = true;
        seen.set(record.id, record);
      });
      if (!pagination || page >= pagination.totalPages) break;
    }

    // Un pédiatre connecté doit aussi connaître ses horaires complets.
    if (role === "pediatre" && state.user) {
      try {
        const { data: schedules } = await PC.api.planning.schedules();
        const self = seen.get(state.user.id) || { ...state.user };
        self.schedules = schedules;
        seen.set(self.id, self);
      } catch (error) { /* planning indisponible : l'annuaire suffit */ }
    }

    // Un secrétaire a besoin du profil de son cabinet.
    if (role === "secretaire" && state.user && state.user.pediatreId) {
      try {
        const { data: doctor } = await PC.api.directory.profile(state.user.pediatreId);
        const record = userToRecord({
          id: doctor.id, role: "PEDIATRE", firstName: doctor.firstName, lastName: doctor.lastName,
          phone: doctor.phone, photo: doctor.photo, status: "ACTIVE", createdAt: new Date().toISOString(),
          pediatrician: {
            specialty: doctor.specialty, clinic: doctor.clinic, district: doctor.district,
            experienceYears: doctor.experience, fee: doctor.fee, hours: doctor.hours, bio: doctor.bio,
            languages: doctor.languages, validationStatus: doctor.validationStatus, visible: doctor.visible
          }
        });
        record.generated = true;
        seen.set(record.id, record);
      } catch (error) { /* cabinet introuvable */ }
    }

    const records = [...seen.values()];
    replaceCollection("users", records);
    return records;
  }

  async function hydrateChildren() {
    if (!state.user || state.user.role !== "parent") {
      replaceCollection("children", []);
      return [];
    }
    const { data } = await PC.api.children.list();
    const records = data.map(childToRecord);
    replaceCollection("children", records);

    // Miroir `childrenIds` comme l'attend l'entité Parent.
    const parent = repos().users.find(state.user.id);
    if (parent) repos().users.update(parent.id, { childrenIds: records.map((c) => c.id) });
    return records;
  }

  async function hydrateAppointments() {
    if (!state.user) {
      replaceCollection("appointments", []);
      return [];
    }
    const { data } = await PC.api.appointments.list({ pageSize: 100 });
    const records = data.map(appointmentToRecord);
    replaceCollection("appointments", records);
    return records;
  }

  async function hydrateNotifications() {
    if (!state.user) {
      replaceCollection("notifications", []);
      return [];
    }
    const { data } = await PC.api.notifications.list({ pageSize: 50 });
    const records = data.map(notificationToRecord);
    replaceCollection("notifications", records);
    return records;
  }

  async function hydrateEvaluations() {
    const records = [];
    // Les avis publics de chaque cabinet affiché (pour l'annuaire et les fiches).
    const doctors = repos().users.all().filter((u) => u.role === "pediatre" && u.visible !== false);
    const limited = doctors.slice(0, 12);
    for (const doctor of limited) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const { data } = await PC.api.directory.evaluations(doctor.id, { pageSize: 20 });
        data.forEach((item) => records.push(evaluationToRecord(item)));
      } catch (error) { /* pas d'avis pour ce cabinet */ }
    }
    replaceCollection("evaluations", records);
    return records;
  }

  /** Construit les créneaux locaux depuis l'agenda de chaque cabinet. */
  async function hydrateSlots(days = 14) {
    const doctors = repos().users.all().filter((u) => u.role === "pediatre" && u.visible !== false);
    const slots = [];
    const limited = doctors.slice(0, 12);
    for (const doctor of limited) {
      try {
        // eslint-disable-next-line no-await-in-loop
        const { data } = await PC.api.directory.agenda(doctor.id, { days });
        data.forEach((day) => {
          (day.open || []).forEach((slot) => {
            slots.push({
              id: slot.id, pediatreId: doctor.id, date: day.date, heure: slot.time,
              status: "open", rdvId: null, createdAt: new Date().toISOString()
            });
          });
          (day.booked || []).forEach((slot) => {
            slots.push({
              id: slot.id, pediatreId: doctor.id, date: day.date, heure: slot.time,
              status: "booked", rdvId: null, createdAt: new Date().toISOString()
            });
          });
        });
      } catch (error) { /* agenda indisponible */ }
    }
    replaceCollection("slots", slots);
    return slots;
  }

  async function hydrate() {
    state.pending += 1;
    try {
      await loadSession();
      const role = state.user ? state.user.role : null;
      await hydrateUsers(role);
      await Promise.all([hydrateChildren(), hydrateAppointments(), hydrateNotifications()]);
      await hydrateEvaluations();
      if (role !== "admin") await hydrateSlots();
      state.hydratedFor = state.user ? state.user.id : "guest";
      state.lastSync = new Date();
      state.error = null;
      PC.db.bus.emit("api:hydrated", { user: state.user });
      return state.user;
    } finally {
      state.pending -= 1;
    }
  }

  /** Rafraîchit uniquement les rendez-vous (après une action métier). */
  async function refreshAppointments() {
    const records = await hydrateAppointments();
    PC.db.bus.emit("appointments:change", records);
    return records;
  }

  async function refreshNotifications() {
    return hydrateNotifications();
  }

  /* --------------------------- Détection backend ------------------------- */

  async function probe() {
    try {
      const result = await PC.api.health();
      state.online = result.status === "ok" || result.status === "degraded";
      state.error = state.online ? null : "Base de données indisponible.";
    } catch (error) {
      state.online = false;
      state.error = error.message;
    }
    return state.online;
  }

  /** Affiche un avertissement clair si le backend est injoignable. */
  function warnOffline() {
    const banner = document.createElement("div");
    banner.className = "api-offline-banner";
    banner.setAttribute("role", "alert");
    banner.innerHTML = `<b>Serveur PediCare indisponible.</b>
      <span>Les données ne peuvent pas être chargées. Démarrez le backend :
      <code>cd backend &amp;&amp; npm start</code>, puis rechargez la page.</span>`;
    document.body.prepend(banner);
  }

  return {
    state,
    probe,
    hydrate,
    loadSession,
    login,
    logout,
    refreshAppointments,
    refreshNotifications,
    hydrateNotifications,
    hydrateChildren,
    hydrateEvaluations,
    hydrateSlots,
    warnOffline,
    enqueue,
    upsertLocal,
    removeLocal,
    userToRecord,
    appointmentToRecord,
    childToRecord,
    evaluationToRecord,
    notificationToRecord,
    isReady: () => state.ready,
    setReady: (value) => { state.ready = Boolean(value); }
  };
})();
