/* ==========================================================================
   PediCare — api-commands.js
   Couche de commandes asynchrones utilisées par les interfaces.

   Le rendu de l'interface reste synchrone (services + dépôts hydratés), mais
   toute *écriture* part vers l'API : chaque commande renvoie une promesse et
   met à jour les dépôts locaux avec la réponse du serveur. Les statuts et les
   codes viennent donc de PostgreSQL, jamais d'une décision du navigateur.
   ========================================================================== */
PC.remote = (() => {
  const api = PC.api;
  const bridge = PC.apiBridge;

  /** Normalise une erreur API en objet `{ ok:false, error }` pour l'UI. */
  const fail = (error) => {
    const message = error && error.message ? error.message : "Action impossible pour le moment.";
    return { ok: false, error: message, code: error && error.code, status: error && error.status };
  };

  const local = {
    appointment: (record) => bridge.upsertLocal("appointments", bridge.appointmentToRecord(record)),
    child: (record) => bridge.upsertLocal("children", bridge.childToRecord(record)),
    user: (record) => bridge.upsertLocal("users", bridge.userToRecord(record)),
    evaluation: (record) => bridge.upsertLocal("evaluations", bridge.evaluationToRecord(record))
  };

  const notifyChanged = (event, payload) => PC.db.bus.emit(event, payload);

  /* ------------------------------ Rendez-vous ---------------------------- */

  /**
   * Réservation. En mode invité (parcours sans compte), `input.guest` contient
   * le parent et l'enfant à créer avant la prise de rendez-vous.
   */
  async function book(input) {
    try {
      const payload = {
        pediatreId: input.pediatreId,
        date: input.date,
        heure: input.heure,
        motif: input.motif
      };
      if (input.enfantId) payload.enfantId = input.enfantId;

      // Le cabinet (secrétaire / administrateur) saisit un patient hors plateforme.
      if (!bridge.state.user) {
        if (!input.guest) {
          return { ok: false, error: "Connectez-vous pour réserver.", code: "AUTH_REQUIRED" };
        }
        return {
          ok: false,
          error: "Créez un compte parent (gratuit) pour réserver : la réservation est enregistrée dans votre espace.",
          code: "AUTH_REQUIRED"
        };
      }
      if (bridge.state.user.role !== "parent") {
        payload.childName = input.childName;
        payload.parentName = input.parentName;
        payload.phone = input.phone;
        payload.status = "CONFIRMED";
      }

      const { data } = await api.appointments.create(payload);
      const record = local.appointment(data);
      notifyChanged("appointment:created", record);
      await bridge.refreshNotifications();
      return { ok: true, appointment: record };
    } catch (error) {
      return fail(error);
    }
  }

  async function confirm(id) {
    try {
      const { data } = await api.appointments.changeStatus(id, "CONFIRMED");
      local.appointment(data);
      await bridge.refreshAppointments();
      await bridge.refreshNotifications();
      return { ok: true, appointment: data };
    } catch (error) {
      return fail(error);
    }
  }

  async function complete(id) {
    try {
      const { data } = await api.appointments.changeStatus(id, "COMPLETED");
      local.appointment(data);
      await bridge.refreshAppointments();
      await bridge.refreshNotifications();
      return { ok: true, appointment: data };
    } catch (error) {
      return fail(error);
    }
  }

  async function cancel(id, { reason = "", by = "user" } = {}) {
    try {
      const { data } = await api.appointments.cancel(id, reason || `Annulé par ${by}`);
      local.appointment(data);
      await bridge.refreshAppointments();
      await bridge.refreshNotifications();
      return { ok: true, appointment: data };
    } catch (error) {
      return fail(error);
    }
  }

  async function reschedule(id, payload) {
    try {
      const { data } = await api.appointments.reschedule(id, payload);
      local.appointment(data);
      await bridge.refreshAppointments();
      await bridge.refreshNotifications();
      return { ok: true, appointment: data };
    } catch (error) {
      return fail(error);
    }
  }

  /* -------------------------------- Enfants ------------------------------ */

  async function addChild(payload) {
    try {
      const { data } = await api.children.create(payload);
      const record = local.child(data);
      if (bridge.state.user) {
        const parent = PC.db.repos.users.find(bridge.state.user.id);
        if (parent) {
          PC.db.repos.users.update(parent.id, {
            childrenIds: [...new Set([...(parent.childrenIds || []), record.id])]
          });
        }
      }
      return { ok: true, child: record };
    } catch (error) {
      return fail(error);
    }
  }

  async function updateChild(id, payload) {
    try {
      const { data } = await api.children.update(id, payload);
      return { ok: true, child: local.child(data) };
    } catch (error) {
      return fail(error);
    }
  }

  async function removeChild(id) {
    try {
      await api.children.remove(id);
      bridge.removeLocal("children", id);
      if (bridge.state.user) {
        const parent = PC.db.repos.users.find(bridge.state.user.id);
        if (parent) {
          PC.db.repos.users.update(parent.id, {
            childrenIds: (parent.childrenIds || []).filter((childId) => childId !== id)
          });
        }
      }
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  /* ------------------------------ Évaluations ---------------------------- */

  async function evaluate(appointmentId, { note, commentaire }) {
    try {
      const { data } = await api.evaluation.create(appointmentId, { note, commentaire });
      local.evaluation(data);
      const appointment = PC.db.repos.appointments.find(appointmentId);
      if (appointment) PC.db.repos.appointments.update(appointmentId, { hasEvaluation: true });
      await bridge.refreshNotifications();
      return { ok: true, evaluation: data };
    } catch (error) {
      return fail(error);
    }
  }

  /* -------------------------------- Profil ------------------------------- */

  async function updateProfile(payload) {
    try {
      const { data } = await api.auth.updateProfile(payload);
      bridge.state.user = bridge.userToRecord(data.user);
      local.user(bridge.state.user);
      return { ok: true, user: bridge.state.user };
    } catch (error) {
      return fail(error);
    }
  }

  async function updateDoctorProfile(payload) {
    try {
      const { data } = await api.directory.updateMe(payload);
      const doctor = PC.db.repos.users.find(data.id);
      if (doctor) {
        PC.db.repos.users.update(doctor.id, {
          firstName: data.firstName, lastName: data.lastName, phone: data.phone,
          specialty: data.specialty, clinic: data.clinic, district: data.district,
          experience: data.experience, fee: data.fee, inas: data.inas, hours: data.hours,
          bio: data.bio, languages: data.languages, address: data.clinic
        });
      }
      bridge.state.user = PC.auth.current();
      return { ok: true, doctor: data };
    } catch (error) {
      return fail(error);
    }
  }

  async function changePassword(currentPassword, newPassword) {
    try {
      await api.auth.changePassword(currentPassword, newPassword);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  /* ------------------------------ Planning ------------------------------- */

  async function updateScheduleDay(doctorId, weekday, payload) {
    try {
      const { data } = await api.planning.updateDay(weekday, payload, doctorId);
      const doctor = PC.db.repos.users.find(doctorId);
      if (doctor) {
        const schedules = (doctor.schedules || []).map((day) => (day.day === data.day
          ? { day: data.day, open: data.open, slots: data.slots }
          : day));
        PC.db.repos.users.update(doctorId, { schedules });
      }
      PC.db.bus.emit("planning:change", { doctorId, day: weekday });
      await bridge.hydrateSlots();
      return { ok: true, schedule: data };
    } catch (error) {
      return fail(error);
    }
  }

  async function addSlot(doctorId, { date, time }) {
    try {
      await api.planning.addSlot({ date, time });
      await bridge.hydrateSlots();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  async function removeSlot(slotId) {
    try {
      await api.planning.removeSlot(slotId);
      bridge.removeLocal("slots", slotId);
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  /* --------------------------------- Admin ------------------------------- */

  async function validateDoctor(id, payload) {
    try {
      await api.admin.validate(id, payload || {});
      await bridge.hydrate();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  async function rejectDoctor(id, reason) {
    try {
      await api.admin.reject(id, reason);
      await bridge.hydrate();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  async function suspendUser(id, reason) {
    try {
      await api.admin.suspend(id, reason);
      await bridge.hydrate();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  async function reactivateUser(id) {
    try {
      await api.admin.reactivate(id);
      await bridge.hydrate();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  /* ------------------------------ Notifications -------------------------- */

  async function markAllNotificationsRead() {
    try {
      await api.notifications.markAllRead();
      const userId = bridge.state.user && bridge.state.user.id;
      if (userId) {
        const items = PC.db.repos.notifications.all().map((n) => (n.userId === userId ? { ...n, read: true } : n));
        PC.db.repos.notifications._save(items);
      }
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  async function markNotificationRead(id) {
    try {
      await api.notifications.markRead(id);
      PC.db.repos.notifications.update(id, { read: true });
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  /* -------------------------------- Session ------------------------------ */

  async function login(email, password, expectedRole) {
    try {
      const user = await bridge.login(email, password);
      if (expectedRole && user.role !== expectedRole) {
        await bridge.logout();
        return {
          ok: false,
          error: `Ce compte est un compte « ${PC.config.roleLabels[user.role]} ». Utilisez l'espace correspondant.`
        };
      }
      return { ok: true, user, account: PC.UserFactory.from(PC.db.repos.users.find(user.id) || user) };
    } catch (error) {
      return fail(error);
    }
  }

  async function logout() {
    await bridge.logout();
    return { ok: true };
  }

  async function register(role, payload) {
    try {
      const { data } = await api.auth.register({ role, ...payload });
      const user = bridge.userToRecord(data.user);
      if (role === "parent") {
        bridge.state.user = user;
        await bridge.hydrate();
      }
      return { ok: true, user, requiresValidation: data.requiresValidation };
    } catch (error) {
      return fail(error);
    }
  }

  async function refresh() {
    try {
      await bridge.hydrate();
      return { ok: true };
    } catch (error) {
      return fail(error);
    }
  }

  return {
    book, confirm, complete, cancel, reschedule,
    addChild, updateChild, removeChild, evaluate,
    updateProfile, updateDoctorProfile, changePassword,
    updateScheduleDay, addSlot, removeSlot,
    validateDoctor, rejectDoctor, suspendUser, reactivateUser,
    markAllNotificationsRead, markNotificationRead,
    login, logout, register, refresh, fail
  };
})();
