/* ==========================================================================
   PediCare — services.js
   Couche services du diagramme de classes (simulée côté navigateur) :
     AuthService · RegistrationService · ContactVerifier · PediatricianService
     PlanningService · AppointmentService · EvaluationService
     NotificationChannel (SMS / E-mail) · NotificationObserver · StatisticsObserver
   ========================================================================== */
(function () {
  const U = PC.util;
  const repos = PC.db.repositories;
  const bus = PC.db.bus;

  /* ===================== Notifications (Observer) ===================== */
  class NotificationChannel {
    constructor(name) { this.name = name; }
    async send(notification, user) { // simulation : aucun envoi réseau réel
      return { channel: this.name, to: this.name === "SMS" ? (user && user.phone) : (user && user.email), notificationId: notification.id };
    }
  }
  class SMSChannel extends NotificationChannel { constructor() { super("SMS"); } }
  class EmailChannel extends NotificationChannel { constructor() { super("E-mail"); } }

  class NotificationObserver {
    constructor() { this.channels = [new SMSChannel(), new EmailChannel()]; this.log = []; }
    notify(notification, user) {
      const entry = { at: new Date().toISOString(), notification: notification.id, userId: notification.userId, channels: [] };
      if (user && user.notifySms !== false) entry.channels.push("SMS");
      if (user && user.notifyEmail !== false) entry.channels.push("E-mail");
      this.log.push(entry);
      if (this.log.length > 80) this.log.shift();
      bus.emit("notification:dispatched", entry);
      return entry;
    }
  }
  const notificationObserver = new NotificationObserver();

  const Notifications = {
    push(userId, { type = "info", title, message }) {
      const record = {
        id: U.uid("notif"), userId, type, title, message, read: false,
        createdAt: new Date().toISOString()
      };
      repos.notifications.insert(record);
      const user = repos.users.find(userId);
      notificationObserver.notify(record, user);
      return record;
    },
    forUser(userId) {
      return repos.notifications.filter((n) => n.userId === userId).sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    },
    unread(userId) { return this.forUser(userId).filter((n) => !n.read).length; },
    markRead(id) { return repos.notifications.update(id, { read: true }); },
    markAllRead(userId) {
      const items = repos.notifications.all().map((n) => (n.userId === userId ? { ...n, read: true } : n));
      repos.notifications._save(items);
    },
    remove(id) { repos.notifications.remove(id); }
  };

  /* ===================== Authentification ===================== */
  class AuthService {
    constructor() { this.listeners = new Set(); }

    current() {
      try {
        const raw = localStorage.getItem(PC.config.sessionKey);
        if (!raw) return null;
        const session = JSON.parse(raw);
        const user = repos.users.find(session.userId);
        if (!user) { this.logout(); return null; }
        return PC.UserFactory.from(user);
      } catch (e) { return null; }
    }

    session() {
      try { return JSON.parse(localStorage.getItem(PC.config.sessionKey) || "null"); } catch (e) { return null; }
    }

    login(email, password, expectedRole = null) {
      const normalizedEmail = String(email || "").trim().toLowerCase();
      const user = repos.users.findBy((u) => u.email.toLowerCase() === normalizedEmail);
      if (!user) return { ok: false, error: "Aucun compte ne correspond à cette adresse e-mail." };
      if (!U.verifyPassword(password, user.passwordHash)) return { ok: false, error: "Mot de passe incorrect. Réessayez." };
      if (user.status === "pending") {
        return { ok: false, error: "Votre compte pédiatre est en attente de validation par l'administrateur." };
      }
      if (user.status === "rejected") return { ok: false, error: "Votre demande d'inscription a été refusée. Contactez l'administrateur." };
      if (user.status === "suspended") return { ok: false, error: "Ce compte est suspendu. Contactez l'administrateur." };
      if (expectedRole && user.role !== expectedRole) {
        return { ok: false, error: `Ce compte est un compte « ${PC.config.roleLabels[user.role]} ». Utilisez l'espace correspondant.` };
      }
      localStorage.setItem(PC.config.sessionKey, JSON.stringify({ userId: user.id, role: user.role, loggedInAt: new Date().toISOString() }));
      repos.users.update(user.id, { lastLoginAt: new Date().toISOString() });
      bus.emit("auth:login", user);
      this.listeners.forEach((fn) => fn(user));
      return { ok: true, user: PC.UserFactory.from(repos.users.find(user.id)) };
    }

    logout() {
      localStorage.removeItem(PC.config.sessionKey);
      bus.emit("auth:logout");
      this.listeners.forEach((fn) => fn(null));
    }

    register(role, payload) {
      return PC.RegistrationService.register(role, payload);
    }

    updateProfile(userId, patch) {
      const allowed = ["firstName", "lastName", "phone", "address", "photo", "notifyEmail", "notifySms"];
      const clean = {};
      allowed.forEach((k) => { if (patch[k] !== undefined) clean[k] = patch[k]; });
      const updated = repos.users.update(userId, clean);
      bus.emit("auth:update", updated);
      return updated;
    }

    changePassword(userId, currentPassword, newPassword) {
      const user = repos.users.find(userId);
      if (!user) return { ok: false, error: "Utilisateur introuvable." };
      if (!U.verifyPassword(currentPassword, user.passwordHash)) return { ok: false, error: "Le mot de passe actuel est incorrect." };
      if (String(newPassword).length < 6) return { ok: false, error: "Le nouveau mot de passe doit contenir au moins 6 caractères." };
      repos.users.update(userId, { passwordHash: U.hashPassword(newPassword) });
      return { ok: true };
    }

    onChange(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  }
  const auth = new AuthService();

  /* ===================== Vérification du contact ===================== */
  class ContactVerifier {
    constructor() { this.challenges = new Map(); }
    send(userId, channel) {
      const user = repos.users.find(userId);
      if (!user) return { ok: false, error: "Utilisateur introuvable." };
      const code = String(Math.floor(100000 + Math.random() * 900000));
      this.challenges.set(userId, { code, channel, at: Date.now(), attempts: 0 });
      return {
        ok: true, code, channel,
        target: channel === "SMS" ? user.phone : user.email,
        message: `Code de vérification de démonstration envoyé par ${channel === "SMS" ? "SMS" : "e-mail"} (simulation : aucun envoi réel).`
      };
    }
    verify(userId, code) {
      const challenge = this.challenges.get(userId);
      if (!challenge) return { ok: false, error: "Aucun code en attente. Demandez un nouveau code." };
      if (Date.now() - challenge.at > 10 * 60 * 1000) return { ok: false, error: "Le code a expiré. Demandez un nouveau code." };
      challenge.attempts += 1;
      if (challenge.attempts > 5) return { ok: false, error: "Trop de tentatives. Demandez un nouveau code." };
      if (String(code).trim() !== challenge.code) return { ok: false, error: "Code incorrect. Vérifiez le code reçu (démonstration)." };
      this.challenges.delete(userId);
      repos.users.update(userId, { contactVerified: true, contactVerifiedAt: new Date().toISOString() });
      Notifications.push(userId, { type: "success", title: "Contact vérifié", message: "Votre adresse de contact a bien été vérifiée (démonstration)." });
      return { ok: true };
    }
    pending(userId) { return this.challenges.get(userId) || null; }
  }
  const contactVerifier = new ContactVerifier();

  /* ===================== Inscription ===================== */
  const RegistrationService = {
    emailExists(email, exceptId = null) {
      const normalized = String(email || "").trim().toLowerCase();
      return repos.users.all().some((u) => u.email.toLowerCase() === normalized && u.id !== exceptId);
    },

    register(role, payload = {}) {
      const email = String(payload.email || "").trim().toLowerCase();
      if (!["parent", "pediatre", "secretaire"].includes(role)) return { ok: false, error: "Type de compte non autorisé." };
      if (this.emailExists(email)) return { ok: false, error: "Un compte existe déjà avec cette adresse e-mail." };
      if (!U.isEmail(email)) return { ok: false, error: "Adresse e-mail invalide." };
      if (!String(payload.password || "").length || String(payload.password).length < 6) {
        return { ok: false, error: "Le mot de passe doit contenir au moins 6 caractères." };
      }
      if (payload.password !== payload.confirm) return { ok: false, error: "Les mots de passe ne correspondent pas." };
      if (role === "secretaire" && !payload.pediatreId) return { ok: false, error: "Veuillez sélectionner le pédiatre associé." };

      const base = {
        firstName: String(payload.firstName || "").trim(),
        lastName: String(payload.lastName || "").trim(),
        email,
        passwordHash: U.hashPassword(payload.password),
        phone: String(payload.phone || "").trim(),
        address: String(payload.address || "").trim(),
        notifyEmail: payload.notifyEmail !== false,
        notifySms: payload.notifySms !== false,
        generated: false
      };
      if (!base.firstName || !base.lastName) return { ok: false, error: "Le nom et le prénom sont obligatoires." };

      let entity;
      if (role === "parent") {
        entity = new PC.Parent({ ...base, childrenIds: [] });
      } else if (role === "pediatre") {
        entity = new PC.Pediatre({
          ...base,
          specialty: payload.specialty || "Pédiatrie générale",
          clinic: payload.clinic || payload.address || "",
          district: payload.district || "Centre-ville",
          experience: payload.experience || 0,
          inas: payload.inas || "",
          bio: payload.bio || "",
          fee: payload.fee || PC.config.feeDefault,
          status: "pending",
          validationStatus: "pending",
          visible: false,
          schedules: [0, 1, 2, 3, 4, 5, 6].map((day) => ({ day, open: day !== 5, slots: day !== 5 ? ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00"] : [] }))
        });
      } else {
        const doctor = repos.users.find(payload.pediatreId);
        if (!doctor || doctor.role !== "pediatre") return { ok: false, error: "Pédiatre associé introuvable." };
        entity = new PC.Secretaire({ ...base, pediatreId: doctor.id });
      }

      const record = repos.users.insert(entity);

      if (role === "parent") {
        Notifications.push(record.id, {
          type: "success", title: "Bienvenue sur PediCare",
          message: "Votre compte parent a été créé. Ajoutez votre enfant puis réservez votre premier rendez-vous."
        });
        return { ok: true, user: record, message: "Compte parent créé avec succès." };
      }
      if (role === "pediatre") {
        repos.users.filter((u) => u.role === "admin").forEach((admin) => {
          Notifications.push(admin.id, {
            type: "warning", title: "Nouvelle demande d'inscription",
            message: `Le Dr ${record.firstName} ${record.lastName} (${record.specialty}) demande la validation de son profil.`
          });
        });
        return {
          ok: true, user: record, pending: true,
          message: "Demande envoyée. Votre compte pédiatre doit être validé par l'administrateur avant la première connexion (démonstration)."
        };
      }
      Notifications.push(record.id, {
        type: "success", title: "Compte secrétaire créé",
        message: `Vous êtes associée au Dr ${(repos.users.find(record.pediatreId) || {}).firstName || ""} ${(repos.users.find(record.pediatreId) || {}).lastName || ""}.`
      });
      return { ok: true, user: record, message: "Compte secrétaire créé avec succès." };
    }
  };

  /* ===================== Pédiatres ===================== */
  class PediatricianService {
    all({ includePending = false } = {}) {
      return repos.users
        .filter((u) => u.role === "pediatre" && (includePending || (u.status === "active" && u.visible !== false)))
        .map((u) => PC.UserFactory.from(u));
    }
    find(id) {
      const raw = repos.users.find(id);
      return raw && raw.role === "pediatre" ? PC.UserFactory.from(raw) : null;
    }
    raw(id) { return repos.users.find(id); }
    publicList() { return this.all().sort((a, b) => b.experience - a.experience); }
    search({ query = "", district = "", specialty = "", sort = "" } = {}) {
      const q = U.normalize(query);
      const list = this.publicList().filter((doc) => {
        const haystack = U.normalize([doc.firstName, doc.lastName, doc.specialty, doc.district, doc.clinic, `dr ${doc.firstName} ${doc.lastName}`].join(" "));
        const matchQuery = !q || haystack.includes(q) || q.split(/\s+/).every((word) => haystack.includes(word));
        const matchDistrict = !district || doc.district === district;
        const matchSpecialty = !specialty || doc.specialty === specialty;
        return matchQuery && matchDistrict && matchSpecialty;
      });
      if (!sort) return list;
      const rating = (d) => this.ratings(d.id).average || 0;
      const by = {
        rating: (a, b) => rating(b) - rating(a) || (b.reviews || 0) - (a.reviews || 0),
        fee: (a, b) => Number(a.fee || 0) - Number(b.fee || 0),
        feeDesc: (a, b) => Number(b.fee || 0) - Number(a.fee || 0),
        experience: (a, b) => Number(b.experience || 0) - Number(a.experience || 0),
        name: (a, b) => String(a.lastName).localeCompare(String(b.lastName), "fr")
      }[sort];
      return by ? list.slice().sort(by) : list;
    }
    districts() { return [...new Set(this.all().map((d) => d.district))].sort(); }
    specialties() { return [...new Set(this.all().map((d) => d.specialty))].sort(); }
    ratings(doctorId) {
      const evals = repos.evaluations.filter((e) => e.pediatreId === doctorId);
      return { count: evals.length, average: U.average(evals.map((e) => e.note)) };
    }
    reviews(doctorId) {
      return repos.evaluations
        .filter((e) => e.pediatreId === doctorId)
        .sort((a, b) => new Date(b.date) - new Date(a.date));
    }
    pending() { return repos.users.filter((u) => u.role === "pediatre" && u.status === "pending"); }
    validate(id) {
      const doctor = repos.users.find(id);
      if (!doctor) return null;
      const updated = repos.users.update(id, { status: "active", validationStatus: "active", visible: true });
      Notifications.push(id, {
        type: "success", title: "Profil validé",
        message: "Votre profil pédiatre a été validé par l'administrateur. Vous pouvez désormais recevoir des rendez-vous."
      });
      PC.PlanningService.ensureScheduleSlots(id, 21);
      return updated;
    }
    reject(id) {
      const doctor = repos.users.find(id);
      if (!doctor) return null;
      const updated = repos.users.update(id, { status: "rejected", validationStatus: "rejected", visible: false });
      Notifications.push(id, {
        type: "warning", title: "Profil refusé",
        message: "Votre demande d'inscription a été refusée. Veuillez contacter l'administration de PediCare."
      });
      return updated;
    }
    suspend(id) { return repos.users.update(id, { status: "suspended" }); }
    reactivate(id) { return repos.users.update(id, { status: "active", visible: true, validationStatus: "active" }); }
    secretariesOf(doctorId) { return repos.users.filter((u) => u.role === "secretaire" && u.pediatreId === doctorId); }
    doctorOfSecretary(secretaryId) {
      const sec = repos.users.find(secretaryId);
      return sec && sec.pediatreId ? this.find(sec.pediatreId) : null;
    }
  }
  const pediatricians = new PediatricianService();

  /* ===================== Planning / créneaux ===================== */
  class PlanningService {
    slotId(doctorId, date, time) { return `slot-${doctorId}-${date}-${time.replace(":", "")}`; }

    ensureScheduleSlots(doctorId, days = 21) {
      const doctor = repos.users.find(doctorId);
      if (!doctor || !Array.isArray(doctor.schedules) || !doctor.schedules.length) return;
      const today = U.startOfDay(new Date());
      const existing = new Set(repos.slots.filter((s) => s.pediatreId === doctorId).map((s) => s.id));
      const additions = [];
      for (let i = 0; i < days; i++) {
        const date = U.addDays(today, i);
        const schedule = doctor.schedules.find((s) => s.day === date.getDay());
        if (!schedule || !schedule.open) continue;
        schedule.slots.forEach((time) => {
          const id = this.slotId(doctorId, U.isoDate(date), time);
          if (existing.has(id)) return;
          existing.add(id);
          additions.push({
            id, pediatreId: doctorId, date: U.isoDate(date), heure: time, status: "open", rdvId: null,
            createdAt: new Date().toISOString()
          });
        });
      }
      if (additions.length) repos.slots.insertMany(additions);
      return additions.length;
    }

    ensureAll(days = 21) { pediatricians.all().forEach((doc) => this.ensureScheduleSlots(doc.id, days)); }

    slotsFor(doctorId, date) {
      return repos.slots
        .filter((s) => s.pediatreId === doctorId && s.date === date)
        .sort((a, b) => a.heure.localeCompare(b.heure));
    }

    openSlots(doctorId, date) {
      return this.slotsFor(doctorId, date).filter((s) => s.status === "open");
    }

    upcomingDays(doctorId, count = 7, fromDate = null) {
      const start = fromDate ? U.parseISO(fromDate) : U.startOfDay(new Date());
      const days = [];
      for (let i = 0; i < count; i++) {
        const date = U.addDays(start, i);
        const iso = U.isoDate(date);
        const slots = this.slotsFor(doctorId, iso);
        days.push({
          date: iso, day: date.getDay(), weekday: PC.config.weekdays[date.getDay()],
          weekdayShort: PC.config.weekdaysShort[date.getDay()], dayNumber: date.getDate(),
          monthShort: U.MONTHS_SHORT[date.getMonth()], open: slots.filter((s) => s.status === "open"),
          booked: slots.filter((s) => s.status === "booked"), total: slots.length, isToday: i === 0
        });
      }
      return days;
    }

    isSlotOpen(doctorId, date, time) {
      const slot = repos.slots.findBy((s) => s.pediatreId === doctorId && s.date === date && s.heure === time);
      if (!slot) return false;
      if (slot.status !== "open") return false;
      const clash = repos.appointments.findBy((a) =>
        a.pediatreId === doctorId && a.date === date && a.heure === time && !["cancelled"].includes(a.status));
      return !clash;
    }

    markBooked(doctorId, date, time, appointmentId) {
      const slot = repos.slots.findBy((s) => s.pediatreId === doctorId && s.date === date && s.heure === time);
      if (slot) repos.slots.update(slot.id, { status: "booked", rdvId: appointmentId });
    }

    release(doctorId, date, time) {
      const slot = repos.slots.findBy((s) => s.pediatreId === doctorId && s.date === date && s.heure === time);
      if (slot) repos.slots.update(slot.id, { status: "open", rdvId: null });
    }

    addSlot(doctorId, date, time, { force = false } = {}) {
      if (repos.slots.findBy((s) => s.pediatreId === doctorId && s.date === date && s.heure === time)) {
        return { ok: false, error: "Ce créneau existe déjà pour cette date." };
      }
      const id = this.slotId(doctorId, date, time);
      repos.slots.insert({ id, pediatreId: doctorId, date, heure: time, status: "open", rdvId: null, createdAt: new Date().toISOString() });
      if (force) return { ok: true };
      return { ok: true };
    }

    removeSlot(slotId) {
      const slot = repos.slots.find(slotId);
      if (!slot) return { ok: false, error: "Créneau introuvable." };
      if (slot.status === "booked") return { ok: false, error: "Impossible de supprimer un créneau déjà réservé." };
      repos.slots.remove(slotId);
      return { ok: true };
    }

    updateScheduleDay(doctorId, day, patch) {
      const doctor = repos.users.find(doctorId);
      if (!doctor) return null;
      const schedules = (doctor.schedules || []).map((s) => (s.day === day ? { ...s, ...patch } : s));
      const updated = repos.users.update(doctorId, { schedules });
      const schedule = schedules.find((s) => s.day === day);
      if (schedule) this.syncPublishedSlots(doctorId, day, schedule);
      bus.emit("planning:change", { doctorId, day });
      return updated;
    }

    /** Aligne les créneaux libres déjà publiés sur les horaires récurrents d'un jour. */
    syncPublishedSlots(doctorId, day, schedule) {
      const todayISO = U.todayISO();
      const wanted = new Set(schedule.open ? schedule.slots : []);
      repos.slots.removeWhere((slot) => {
        if (slot.pediatreId !== doctorId || slot.date < todayISO || slot.status !== "open") return false;
        if (U.parseISO(slot.date).getDay() !== day) return false;
        return !wanted.has(slot.heure);
      });
      if (!schedule.open) return;
      /* Ajoute les heures nouvellement déclarées pour les 21 prochains jours. */
      const today = U.startOfDay(new Date());
      const existing = new Set(repos.slots.filter((s) => s.pediatreId === doctorId).map((s) => s.id));
      const additions = [];
      for (let i = 0; i < 21; i++) {
        const date = U.addDays(today, i);
        if (date.getDay() !== day) continue;
        schedule.slots.forEach((time) => {
          const id = this.slotId(doctorId, U.isoDate(date), time);
          if (existing.has(id)) return;
          existing.add(id);
          additions.push({ id, pediatreId: doctorId, date: U.isoDate(date), heure: time, status: "open", rdvId: null, createdAt: new Date().toISOString() });
        });
      }
      if (additions.length) repos.slots.insertMany(additions);
    }

    /** Horaires par défaut (matin) utilisés lorsqu'un jour fermé est réouvert. */
    defaultTimesFor(doctorId) {
      const doctor = repos.users.find(doctorId);
      const shift = (doctor && doctor.shift) || "morning";
      if (shift === "afternoon") return ["13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"];
      if (shift === "mixed") return ["08:30", "09:00", "09:30", "10:00", "13:30", "14:00", "14:30"];
      return ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];
    }

    addScheduleTime(doctorId, day, time) {
      const doctor = repos.users.find(doctorId);
      const schedule = doctor.schedules.find((s) => s.day === day);
      if (!schedule) return { ok: false };
      if (schedule.slots.includes(time)) return { ok: false, error: "Cette heure est déjà proposée ce jour." };
      const slots = [...schedule.slots, time].sort();
      this.updateScheduleDay(doctorId, day, { slots, open: true });
      return { ok: true };
    }

    removeScheduleTime(doctorId, day, time) {
      const doctor = repos.users.find(doctorId);
      const schedule = doctor.schedules.find((s) => s.day === day);
      if (!schedule) return { ok: false };
      this.updateScheduleDay(doctorId, day, { slots: schedule.slots.filter((t) => t !== time) });
      /* Retire aussi les créneaux déjà publiés (non réservés) pour cette heure et ce jour de semaine. */
      const todayISO = U.todayISO();
      repos.slots.removeWhere((slot) => {
        if (slot.pediatreId !== doctorId || slot.heure !== time || slot.status !== "open" || slot.date < todayISO) return false;
        return U.parseISO(slot.date).getDay() === day;
      });
      return { ok: true };
    }

    /** Régénère les créneaux ouverts futurs d'un pédiatre sans toucher aux réservations existantes. */
    regenerateFuture(doctorId, days = 21) {
      const todayISO = U.todayISO();
      repos.slots.removeWhere((s) => s.pediatreId === doctorId && s.date >= todayISO && s.status === "open");
      return this.ensureScheduleSlots(doctorId, days);
    }

    doctorSlotsList(doctorId, { from = null, to = null } = {}) {
      return repos.slots
        .filter((s) => s.pediatreId === doctorId && (!from || s.date >= from) && (!to || s.date <= to))
        .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));
    }
  }
  const planning = new PlanningService();
  PC.PlanningService = planning;

  /* ===================== Rendez-vous ===================== */
  class AppointmentService {
    all() { return repos.appointments.all(); }
    find(id) { return repos.appointments.find(id); }
    byCode(code) {
      const clean = String(code || "").replace(/\s/g, "").toUpperCase();
      return repos.appointments.findBy((a) => String(a.code).replace(/\s/g, "").toUpperCase() === clean);
    }
    forParent(parentId) {
      return repos.appointments.filter((a) => a.parentId === parentId)
        .sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));
    }
    upcomingForParent(parentId) {
      return this.forParent(parentId)
        .filter((a) => ["pending", "confirmed"].includes(a.status) && a.date >= U.todayISO())
        .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));
    }
    forDoctor(doctorId) {
      return repos.appointments.filter((a) => a.pediatreId === doctorId)
        .sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));
    }
    forDoctorOnDate(doctorId, date) {
      return this.forDoctor(doctorId).filter((a) => a.date === date && a.status !== "cancelled")
        .sort((a, b) => a.heure.localeCompare(b.heure));
    }
    forSecretary(secretaryId) {
      const sec = repos.users.find(secretaryId);
      if (!sec) return [];
      return this.forDoctor(sec.pediatreId);
    }
    today() { return this.all().filter((a) => a.date === U.todayISO()); }

    create(input = {}) {
      const { parentId = "", enfantId = "", pediatreId, date, heure, motif = "Consultation" } = input;
      if (!pediatreId || !date || !heure) return { ok: false, error: "Pédiatre, date et heure sont obligatoires." };
      const doctorRaw = repos.users.find(pediatreId);
      if (!doctorRaw) return { ok: false, error: "Pédiatre introuvable." };
      if (doctorRaw.status !== "active") return { ok: false, error: "Ce pédiatre n'est pas disponible à la réservation." };
      if (U.daysBetween(new Date(), U.parseISO(date)) < 0) return { ok: false, error: "La date choisie est déjà passée." };
      if (!/^\d{2}:\d{2}$/.test(heure)) return { ok: false, error: "Heure invalide." };
      if (!planning.isSlotOpen(pediatreId, date, heure)) {
        return { ok: false, error: "Ce créneau vient d'être réservé. Merci d'en choisir un autre." };
      }
      let child = null;
      let parent = null;
      if (parentId) {
        parent = repos.users.find(parentId);
        if (!parent) return { ok: false, error: "Compte parent introuvable." };
        if (enfantId) {
          child = repos.children.find(enfantId);
          if (!child || child.parentId !== parentId) return { ok: false, error: "Enfant introuvable pour ce compte." };
        }
      }
      const parentName = input.parentName || (parent ? `${parent.firstName} ${parent.lastName}` : "Patient");
      const childName = input.childName || (child ? `${child.firstName} ${child.lastName}` : parentName);
      const entity = new PC.RendezVous({
        parentId, enfantId, pediatreId, date, heure, motif,
        status: input.status || "pending",
        source: input.source || (parentId ? "parent" : "secretaire"),
        secretaireId: input.secretaireId || null,
        childName, parentName,
        phone: input.phone || (parent ? parent.phone : ""),
        docteurName: `Dr. ${doctorRaw.firstName} ${doctorRaw.lastName}`,
        clinic: doctorRaw.clinic,
        fee: input.fee != null ? input.fee : doctorRaw.fee
      });
      const record = repos.appointments.insert(entity);
      planning.markBooked(pediatreId, date, heure, record.id);

      Notifications.push(
        doctorRaw.id,
        {
          type: "appointment", title: "Nouvelle réservation",
          message: `${parentName} a réservé le ${U.formatDate(date)} à ${heure} pour ${childName}.`
        }
      );
      if (parentId) {
        Notifications.push(parentId, {
          type: "appointment", title: "Rendez-vous enregistré",
          message: `Votre rendez-vous avec ${record.docteurName} le ${U.formatDate(date)} à ${heure} est ${record.status === "confirmed" ? "confirmé" : "en attente de confirmation"}. Code : ${record.code}.`
        });
      }
      const secretary = repos.users.findBy((u) => u.role === "secretaire" && u.pediatreId === pediatreId);
      if (secretary) {
        Notifications.push(secretary.id, {
          type: "appointment", title: "Nouveau rendez-vous au planning",
          message: `${childName} — ${U.formatDate(date)} à ${heure} avec ${record.docteurName}.`
        });
      }
      bus.emit("appointment:created", record);
      return { ok: true, appointment: record };
    }

    cancel(id, { by = "user", reason = "" } = {}) {
      const appt = repos.appointments.find(id);
      if (!appt) return { ok: false, error: "Rendez-vous introuvable." };
      if (appt.status === "cancelled") return { ok: false, error: "Ce rendez-vous est déjà annulé." };
      if (appt.status === "completed") return { ok: false, error: "Un rendez-vous terminé ne peut pas être annulé." };
      repos.appointments.update(id, { status: "cancelled", updatedAt: new Date().toISOString(), cancelReason: reason });
      planning.release(appt.pediatreId, appt.date, appt.heure);
      if (appt.parentId) {
        Notifications.push(appt.parentId, {
          type: "warning", title: "Rendez-vous annulé",
          message: `Le rendez-vous du ${U.formatDate(appt.date)} à ${appt.heure} avec ${appt.docteurName} a été annulé${reason ? ` (${reason})` : ""}.`
        });
      }
      Notifications.push(appt.pediatreId, {
        type: "warning", title: "Rendez-vous annulé",
        message: `${appt.childName} — ${U.formatDate(appt.date)} à ${appt.heure} a été annulé (${by}).`
      });
      bus.emit("appointment:cancelled", { ...appt, status: "cancelled" });
      return { ok: true };
    }

    confirm(id) {
      const appt = repos.appointments.find(id);
      if (!appt) return { ok: false, error: "Rendez-vous introuvable." };
      const updated = repos.appointments.update(id, { status: "confirmed", updatedAt: new Date().toISOString() });
      if (appt.parentId) {
        Notifications.push(appt.parentId, {
          type: "success", title: "Rendez-vous confirmé",
          message: `Votre rendez-vous du ${U.formatDate(appt.date)} à ${appt.heure} avec ${appt.docteurName} est confirmé.`
        });
      }
      bus.emit("appointment:updated", updated);
      return { ok: true, appointment: updated };
    }

    complete(id) {
      const appt = repos.appointments.find(id);
      if (!appt) return { ok: false, error: "Rendez-vous introuvable." };
      const updated = repos.appointments.update(id, { status: "completed", completedAt: new Date().toISOString(), updatedAt: new Date().toISOString() });
      if (appt.parentId) {
        Notifications.push(appt.parentId, {
          type: "success", title: "Consultation terminée",
          message: `La consultation du ${U.formatDate(appt.date)} avec ${appt.docteurName} est terminée. Vous pouvez évaluer le pédiatre.`
        });
      }
      bus.emit("appointment:updated", updated);
      return { ok: true, appointment: updated };
    }

    reschedule(id, date, heure) {
      const appt = repos.appointments.find(id);
      if (!appt) return { ok: false, error: "Rendez-vous introuvable." };
      if (!planning.isSlotOpen(appt.pediatreId, date, heure)) return { ok: false, error: "Ce créneau n'est pas disponible." };
      planning.release(appt.pediatreId, appt.date, appt.heure);
      planning.markBooked(appt.pediatreId, date, heure, id);
      const updated = repos.appointments.update(id, { date, heure, status: "pending", updatedAt: new Date().toISOString() });
      if (appt.parentId) {
        Notifications.push(appt.parentId, {
          type: "appointment", title: "Rendez-vous déplacé",
          message: `Votre rendez-vous avec ${appt.docteurName} a été déplacé au ${U.formatDate(date)} à ${heure}.`
        });
      }
      bus.emit("appointment:updated", updated);
      return { ok: true, appointment: updated };
    }

    verifyCode(code) {
      const appt = this.byCode(code);
      if (!appt) return { ok: false, error: "Aucun rendez-vous ne correspond à ce code de vérification." };
      const doctor = repos.users.find(appt.pediatreId);
      return { ok: true, appointment: appt, doctor };
    }

    search({ query = "", status = "", doctorId = "", date = "" } = {}) {
      const q = U.normalize(query);
      return this.all()
        .filter((a) => (!doctorId || a.pediatreId === doctorId) && (!status || a.status === status) && (!date || a.date === date))
        .filter((a) => {
          if (!q) return true;
          const haystack = U.normalize([a.childName, a.parentName, a.code, a.docteurName, a.phone].join(" "));
          return haystack.includes(q);
        })
        .sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));
    }

    stats(doctorId = null) {
      const list = doctorId ? this.forDoctor(doctorId) : this.all();
      const today = U.todayISO();
      return {
        total: list.length,
        pending: list.filter((a) => a.status === "pending").length,
        confirmed: list.filter((a) => a.status === "confirmed").length,
        cancelled: list.filter((a) => a.status === "cancelled").length,
        completed: list.filter((a) => a.status === "completed").length,
        today: list.filter((a) => a.date === today && a.status !== "cancelled").length,
        upcoming: list.filter((a) => a.date >= today && ["pending", "confirmed"].includes(a.status)).length,
        revenue: list.filter((a) => a.status === "completed").reduce((sum, a) => sum + Number(a.fee || 0), 0)
      };
    }
  }
  const appointments = new AppointmentService();

  /* ===================== Évaluations ===================== */
  const EvaluationService = {
    add({ parentId, pediatreId, rendezVousId = "", note, commentaire = "" }) {
      const parent = repos.users.find(parentId);
      if (!parent) return { ok: false, error: "Compte parent introuvable." };
      const existing = repos.evaluations.findBy((e) => e.rendezVousId === rendezVousId && e.parentId === parentId);
      if (existing) return { ok: false, error: "Vous avez déjà évalué ce rendez-vous." };
      if (!note || Number(note) < 1) return { ok: false, error: "Veuillez sélectionner une note." };
      const evaluation = new PC.Evaluation({
        parentId, pediatreId, rendezVousId, note: Number(note), commentaire,
        parentName: `${parent.firstName} ${parent.lastName}`
      });
      const record = repos.evaluations.insert(evaluation);
      const doctor = repos.users.find(pediatreId);
      if (doctor) {
        Notifications.push(pediatreId, {
          type: "info", title: "Nouvelle évaluation",
          message: `${parent.firstName} ${parent.lastName} vous a attribué ${note}/5.`
        });
      }
      bus.emit("evaluation:created", record);
      return { ok: true, evaluation: record };
    },
    forDoctor(doctorId) {
      return repos.evaluations.filter((e) => e.pediatreId === doctorId)
        .sort((a, b) => new Date(b.date) - new Date(a.date));
    },
    forParent(parentId) { return repos.evaluations.filter((e) => e.parentId === parentId); },
    hasEvaluated(rendezVousId, parentId) {
      return Boolean(repos.evaluations.findBy((e) => e.rendezVousId === rendezVousId && e.parentId === parentId));
    },
    summary(doctorId) {
      const list = this.forDoctor(doctorId);
      const average = U.average(list.map((e) => e.note));
      const distribution = [5, 4, 3, 2, 1].map((n) => ({
        note: n, count: list.filter((e) => Number(e.note) === n).length,
        pct: list.length ? Math.round((list.filter((e) => Number(e.note) === n).length / list.length) * 100) : 0
      }));
      return { count: list.length, average, distribution };
    }
  };

  /* ===================== Statistiques (StatisticsObserver) ===================== */
  class StatisticsObserver {
    overview() {
      const users = repos.users.all();
      const appts = repos.appointments.all();
      const today = U.todayISO();
      const doctors = users.filter((u) => u.role === "pediatre");
      const parents = users.filter((u) => u.role === "parent");
      const activeDoctors = doctors.filter((d) => d.status === "active");
      const pendingDoctors = doctors.filter((d) => d.status === "pending");
      const last7 = Array.from({ length: 7 }, (_, i) => {
        const date = U.isoDate(U.addDays(new Date(), -(6 - i)));
        return {
          date, label: PC.config.weekdaysShort[U.parseISO(date).getDay()],
          count: appts.filter((a) => a.date === date && a.status !== "cancelled").length,
          bookings: appts.filter((a) => a.date === date)
        };
      });
      const districts = [...new Set(doctors.map((d) => d.district))];
      return {
        users: users.length,
        doctors: doctors.length,
        activeDoctors: activeDoctors.length,
        pendingDoctors: pendingDoctors.length,
        parents: parents.length,
        secretaries: users.filter((u) => u.role === "secretaire").length,
        appointments: appts.length,
        todayAppointments: appts.filter((a) => a.date === today && a.status !== "cancelled").length,
        cancelled: appts.filter((a) => a.status === "cancelled").length,
        completed: appts.filter((a) => a.status === "completed").length,
        pending: appts.filter((a) => a.status === "pending").length,
        evaluations: repos.evaluations.count(),
        averageRating: U.average(repos.evaluations.all().map((e) => e.note)),
        districts: districts.length,
        last7,
        revenue: appts.filter((a) => a.status === "completed").reduce((s, a) => s + Number(a.fee || 0), 0)
      };
    }
    perDoctor() {
      const appts = repos.appointments.all();
      return pediatricians.all({ includePending: true }).map((doc) => {
        const list = appts.filter((a) => a.pediatreId === doc.id);
        const evals = repos.evaluations.filter((e) => e.pediatreId === doc.id);
        return {
          doctor: doc,
          appointments: list.length,
          completed: list.filter((a) => a.status === "completed").length,
          upcoming: list.filter((a) => a.date >= U.todayISO() && ["pending", "confirmed"].includes(a.status)).length,
          rating: U.average(evals.map((e) => e.note)),
          reviews: evals.length
        };
      });
    }
  }
  const statistics = new StatisticsObserver();

  /* ===================== Lecture rapide ===================== */
  const Children = {
    forParent(parentId) { return repos.children.filter((c) => c.parentId === parentId); },
    find(id) { return repos.children.find(id); },
    add(parentId, payload) {
      const child = new PC.Enfant({ ...payload, parentId });
      const record = repos.children.insert(child);
      const parent = repos.users.find(parentId);
      if (parent) {
        repos.users.update(parentId, { childrenIds: [...new Set([...(parent.childrenIds || []), record.id])] });
      }
      return record;
    },
    update(id, payload) {
      const allowed = ["firstName", "lastName", "birthDate", "sex", "weight", "bloodType", "notes"];
      const clean = {};
      allowed.forEach((k) => { if (payload[k] !== undefined) clean[k] = payload[k]; });
      return repos.children.update(id, clean);
    },
    remove(id) {
      const child = repos.children.find(id);
      if (child) {
        const parent = repos.users.find(child.parentId);
        if (parent) {
          repos.users.update(parent.id, { childrenIds: (parent.childrenIds || []).filter((cid) => cid !== id) });
        }
      }
      repos.children.remove(id);
    },
    appointmentCount(childId) { return repos.appointments.filter((a) => a.enfantId === childId).length; }
  };

  Object.assign(PC, {
    auth, Notifications, notificationObserver, contactVerifier, RegistrationService, pediatricians,
    appointments, planning, EvaluationService, statistics, Children, StatisticsObserver, AuthService
  });
})();
