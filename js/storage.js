/* ==========================================================================
   PediCare — storage.js
   Simulation de la couche d'accès aux données du diagramme de classes :
     DatabaseConnection (simulée) → Repository<T> → localStorage
   Aucun backend, aucune base réelle. Les données de démonstration sont
   initialisées une seule fois puis persistées dans le navigateur.
   ========================================================================== */
PC.db = (() => {
  const U = PC.util;
  const KEY = PC.config.dbKey;

  /* ---------- Observateurs (patron Observer du diagramme) ---------- */
  class EventBus {
    constructor() { this.subs = new Map(); }
    on(event, fn) {
      if (!this.subs.has(event)) this.subs.set(event, new Set());
      this.subs.get(event).add(fn);
      return () => this.off(event, fn);
    }
    off(event, fn) { const set = this.subs.get(event); if (set) set.delete(fn); }
    emit(event, payload) {
      (this.subs.get(event) || new Set()).forEach((fn) => { try { fn(payload); } catch (e) { console.warn("[PediCare] observer", e); } });
      (this.subs.get("*") || new Set()).forEach((fn) => { try { fn({ event, payload }); } catch (e) { /* ignore */ } });
    }
  }
  const bus = new EventBus();

  /* ---------- Connexion simulée (DatabaseConnection) ---------- */
  class DatabaseConnection {
    constructor(namespace) { this.namespace = namespace; this.connected = false; }
    connect() {
      if (!window.localStorage) throw new Error("Stockage local indisponible dans ce navigateur.");
      this.connected = true;
      return this;
    }
    read() {
      this.connect();
      const raw = localStorage.getItem(this.namespace);
      if (!raw) return null;
      try { return JSON.parse(raw); } catch (e) { console.error("[PediCare] données locales corrompues", e); return null; }
    }
    write(data) { localStorage.setItem(this.namespace, JSON.stringify(data)); return data; }
    clear() { localStorage.removeItem(this.namespace); }
  }

  /* ---------- Dépôt générique (Repository<T>) ---------- */
  class Repository {
    constructor(db, collection) {
      this.db = db;
      this.collection = collection;
    }
    _all() {
      const data = this.db.read() || {};
      return Array.isArray(data[this.collection]) ? data[this.collection] : [];
    }
    _save(items) {
      const data = this.db.read() || {};
      data[this.collection] = items;
      this.db.write(data);
      bus.emit("change", { collection: this.collection });
      bus.emit(`${this.collection}:change`, items);
      return items;
    }
    all() { return this._all(); }
    find(id) { return this._all().find((x) => String(x.id) === String(id)) || null; }
    findBy(predicate) { return this._all().find(predicate) || null; }
    filter(predicate) { return this._all().filter(predicate); }
    count(predicate) { return predicate ? this._all().filter(predicate).length : this._all().length; }
    insert(entity) {
      const items = this._all();
      const record = typeof entity.toJSON === "function" ? entity.toJSON() : { ...entity };
      if (!record.id) record.id = U.uid(this.collection.slice(0, 4));
      items.push(record);
      this._save(items);
      return record;
    }
    insertMany(entities) {
      const items = this._all();
      entities.forEach((entity) => {
        const record = typeof entity.toJSON === "function" ? entity.toJSON() : { ...entity };
        if (!record.id) record.id = U.uid(this.collection.slice(0, 4));
        items.push(record);
      });
      this._save(items);
      return items;
    }
    update(id, patch) {
      const items = this._all();
      const idx = items.findIndex((x) => String(x.id) === String(id));
      if (idx === -1) return null;
      items[idx] = { ...items[idx], ...patch };
      this._save(items);
      return items[idx];
    }
    save(entity) {
      const record = typeof entity.toJSON === "function" ? entity.toJSON() : entity;
      return record.id && this.find(record.id) ? this.update(record.id, record) : this.insert(record);
    }
    remove(id) { return this._save(this._all().filter((x) => String(x.id) !== String(id))); }
    removeWhere(predicate) { return this._save(this._all().filter((x) => !predicate(x))); }
  }

  const connection = new DatabaseConnection(KEY).connect();
  const repositories = {
    users: new Repository(connection, "users"),
    children: new Repository(connection, "children"),
    slots: new Repository(connection, "slots"),
    appointments: new Repository(connection, "appointments"),
    evaluations: new Repository(connection, "evaluations"),
    notifications: new Repository(connection, "notifications"),
    messages: new Repository(connection, "messages")
  };

  /* ======================================================================
     Données de démonstration
     ====================================================================== */
  const DEMO_PASSWORD = PC.config.demoPassword;

  const DOCTOR_SEED = [
    {
      id: "doc-amine", firstName: "Amine", lastName: "Benali", email: "amine.benali@pedicare.dz",
      phone: "0550 12 34 56", specialty: "Pédiatrie générale", district: "Centre-ville",
      clinic: "Cabinet médical El Amel — 12, rue Emir Abdelkader", experience: 18, fee: 1500,
      photo: "assets/img/doctor-1.jpg", inas: "14 2026 001", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français", "Anglais"], hours: "Dim – Jeu · 08:30 – 16:30",
      bio: "Pédiatre depuis plus de 18 ans à Tiaret, le Dr Benali assure le suivi médical complet des nouveau-nés, nourrissons et adolescents : croissance, vaccination, nutrition et pathologies courantes de l'enfance.",
      shift: "morning"
    },
    {
      id: "doc-sara", firstName: "Sara", lastName: "Khelifi", email: "sara.khelifi@pedicare.dz",
      phone: "0661 45 78 90", specialty: "Pédiatrie & suivi infantile", district: "Hai Essalem",
      clinic: "Résidence El Wiam, Bâtiment B — Hai Essalem", experience: 12, fee: 1800,
      photo: "assets/img/doctor-2.jpg", inas: "14 2026 002", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français"], hours: "Dim – Jeu · 09:00 – 17:00",
      bio: "Spécialisée dans le suivi régulier du nourrisson et le conseil aux jeunes parents, la Dr Khelifi propose des consultations détaillées consacrées à la croissance, au sommeil, à l'allaitement et à la diversification alimentaire.",
      shift: "afternoon"
    },
    {
      id: "doc-yacine", firstName: "Yacine", lastName: "Boudiaf", email: "yacine.boudiaf@pedicare.dz",
      phone: "0770 23 45 61", specialty: "Néonatologie", district: "Frenda Road",
      clinic: "Polyclinique Ibn Sina — Avenue des Frères Kaidi", experience: 15, fee: 2000,
      photo: "assets/img/doctor-3.jpg", inas: "14 2026 003", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français"], hours: "Dim – Jeu · 08:00 – 15:30",
      bio: "Néonatologue attaché à la maternité de Tiaret, le Dr Boudiaf accompagne les nouveau-nés prématurés et les familles lors des premières semaines de vie, avec un suivi rapproché et rassurant.",
      shift: "morning"
    },
    {
      id: "doc-nadia", firstName: "Nadia", lastName: "Meziane", email: "nadia.meziane@pedicare.dz",
      phone: "0554 87 21 09", specialty: "Pédiatrie & allergies", district: "Boulevard Mohamed V",
      clinic: "Cabinet Les Oliviers — 45, boulevard Mohamed V", experience: 9, fee: 1700,
      photo: "assets/img/doctor-4.jpg", inas: "14 2026 004", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français"], hours: "Dim – Jeu · 09:30 – 16:00",
      bio: "Le Dr Meziane reçoit les enfants présentant des allergies alimentaires, de l'asthme ou des dermatites atopiques, et réalise le bilan allergologique initial avec un accompagnement personnalisé.",
      shift: "mixed"
    },
    {
      id: "doc-karim", firstName: "Karim", lastName: "Belhadj", email: "karim.belhadj@pedicare.dz",
      phone: "0662 33 44 77", specialty: "Pédiatrie & gastro-entérologie", district: "Zaâroura",
      clinic: "Cabinet Zaâroura Santé — Cité Zaâroura, local 3", experience: 21, fee: 1900,
      photo: "assets/img/doctor-5.jpg", inas: "14 2026 005", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français", "Anglais"], hours: "Dim – Mer · 08:30 – 15:00",
      bio: "Pédiatre gastro-entérologue, le Dr Belhadj prend en charge les troubles digestifs du nourrisson, les reflux, les intolérances alimentaires et les douleurs abdominales récurrentes chez l'enfant.",
      shift: "morning"
    },
    {
      id: "doc-imane", firstName: "Imane", lastName: "Saïdi", email: "imane.saidi@pedicare.dz",
      phone: "0779 56 12 30", specialty: "Pédiatrie & neurologie", district: "Aïn Dheb",
      clinic: "Centre médical Aïn Dheb — 8, rue des Oliviers", experience: 7, fee: 2200,
      photo: "assets/img/doctor-6.jpg", inas: "14 2026 006", status: "active", validationStatus: "active",
      languages: ["Arabe", "Français"], hours: "Dim – Jeu · 10:00 – 17:30",
      bio: "Le Dr Saïdi s'intéresse au développement psychomoteur de l'enfant, aux troubles du sommeil et aux suivis neurologiques pédiatriques, en lien avec les orthophonistes et psychologues de Tiaret.",
      shift: "afternoon"
    }
  ];

  const weekdayOpen = (doctor, day) => {
    if (day === 5) return false; // vendredi fermé
    if (["doc-karim"].includes(doctor.id) && day === 4) return false; // mercredi fermé
    return true;
  };

  const slotsForShift = (shift) => {
    const morning = ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30"];
    const afternoon = ["13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"];
    if (shift === "afternoon") return afternoon;
    if (shift === "mixed") return [...morning.slice(0, 4), ...afternoon.slice(0, 3)];
    return morning;
  };

  const buildSchedules = (doctor) => {
    const times = slotsForShift(doctor.shift);
    return [0, 1, 2, 3, 4, 5, 6].map((day) => ({
      day,
      open: weekdayOpen(doctor, day),
      slots: weekdayOpen(doctor, day) ? times : []
    }));
  };

  const PATIENT_SAMPLES = [
    ["Rayan", "Hadj", "Karim Hadj", "0555 10 20 30"],
    ["Nour", "Belaïd", "Samira Belaïd", "0661 44 55 66"],
    ["Adam", "Cherifi", "Mohamed Cherifi", "0770 88 99 11"],
    ["Lyna", "Zerrouki", "Hafida Zerrouki", "0556 77 33 22"],
    ["Ilyes", "Benamara", "Sofiane Benamara", "0662 11 22 33"],
    ["Manel", "Saidi", "Rachida Saidi", "0771 22 33 44"],
    ["Anis", "Tounsi", "Leila Tounsi", "0550 99 88 77"],
    ["Meriem", "Guettaf", "Nassim Guettaf", "0663 45 67 89"],
    ["Zakaria", "Aissaoui", "Yamina Aissaoui", "0772 34 56 78"],
    ["Salsabil", "Kadri", "Amine Kadri", "0554 56 78 90"],
    ["Abdelrahmane", "Merzouk", "Kheira Merzouk", "0665 12 34 56"],
    ["Hiba", "Bendjelloul", "Farouk Bendjelloul", "0773 98 76 54"]
  ];

  /* Générateur pseudo-aléatoire déterministe pour un jeu de données stable */
  const mulberry = (seed) => () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const seedPasswordHash = U.hashPassword(DEMO_PASSWORD);

  const buildBaseUsers = () => {
    const now = new Date().toISOString();
    const users = [];

    users.push({
      id: "usr-admin", role: "admin", firstName: "Lynda", lastName: "Ferhat",
      email: "admin@pedicare.dz", passwordHash: seedPasswordHash, phone: "0550 00 00 01",
      address: "Cité administrative, Tiaret", status: "active", createdAt: now, photo: "",
      notifyEmail: true, notifySms: false, generated: true
    });

    users.push({
      id: "usr-parent", role: "parent", firstName: "Amina", lastName: "Bouzidi",
      email: "parent@pedicare.dz", passwordHash: seedPasswordHash, phone: "0551 23 45 67",
      address: "Cité 200 Logements, Bt 4, Tiaret", status: "active", createdAt: now, photo: "",
      childrenIds: ["child-yacine", "child-lina"], notifyEmail: true, notifySms: true, generated: true
    });

    users.push({
      id: "usr-parent2", role: "parent", firstName: "Samira", lastName: "Belaïd",
      email: "samira.belaid@pedicare.dz", passwordHash: seedPasswordHash, phone: "0661 44 55 66",
      address: "Hai Essalem, Tiaret", status: "active", createdAt: now, photo: "",
      childrenIds: ["child-nour"], notifyEmail: true, notifySms: true, generated: true
    });

    DOCTOR_SEED.forEach((doc) => {
      users.push({
        ...doc, role: "pediatre", passwordHash: seedPasswordHash, address: doc.clinic,
        createdAt: now, notifyEmail: true, notifySms: true, generated: true, visible: true,
        schedules: buildSchedules(doc)
      });
    });

    users.push({
      id: "usr-sec", role: "secretaire", firstName: "Leila", lastName: "Hamdi",
      email: "secretaire@pedicare.dz", passwordHash: seedPasswordHash, phone: "0552 34 56 78",
      address: "Centre-ville, Tiaret", status: "active", createdAt: now, photo: "",
      pediatreId: "doc-amine", notifyEmail: true, notifySms: true, generated: true
    });

    users.push({
      id: "usr-sec2", role: "secretaire", firstName: "Nawel", lastName: "Benziane",
      email: "nawel.benziane@pedicare.dz", passwordHash: seedPasswordHash, phone: "0664 55 66 77",
      address: "Hai Essalem, Tiaret", status: "active", createdAt: now, photo: "",
      pediatreId: "doc-sara", notifyEmail: true, notifySms: true, generated: true
    });

    /* Deux demandes d'inscription en attente pour la démonstration admin */
    users.push({
      id: "usr-doc-pending", role: "pediatre", firstName: "Mourad", lastName: "Talbi",
      email: "mourad.talbi@pedicare.dz", passwordHash: seedPasswordHash, phone: "0553 66 77 88",
      specialty: "Pédiatrie générale", district: "Hai Kermane", clinic: "Cabinet Hai Kermane — 21, rue des Écoles",
      experience: 11, fee: 1600, photo: "", inas: "14 2026 007", status: "pending", validationStatus: "pending",
      address: "Hai Kermane, Tiaret", createdAt: now, languages: ["Arabe", "Français"],
      hours: "Dim – Jeu · 08:30 – 16:00", bio: "Demande d'inscription de démonstration en attente de validation par l'administrateur.",
      notifyEmail: true, notifySms: true, generated: true, visible: false,
      schedules: buildSchedules({ id: "usr-doc-pending", shift: "morning" })
    });
    users.push({
      id: "usr-doc-pending2", role: "pediatre", firstName: "Rym", lastName: "Hachemi",
      email: "rym.hachemi@pedicare.dz", passwordHash: seedPasswordHash, phone: "0774 12 90 45",
      specialty: "Pédiatrie & suivi infantile", district: "Aïn Dheb", clinic: "Cabinet Aïn Dheb — 3, rue des Jardins",
      experience: 4, fee: 1500, photo: "", inas: "14 2026 008", status: "pending", validationStatus: "pending",
      address: "Aïn Dheb, Tiaret", createdAt: now, languages: ["Arabe", "Français"],
      hours: "Dim – Jeu · 09:00 – 16:30", bio: "Demande d'inscription de démonstration en attente de validation.",
      notifyEmail: true, notifySms: true, generated: true, visible: false,
      schedules: buildSchedules({ id: "usr-doc-pending2", shift: "afternoon" })
    });

    return users;
  };

  const buildChildren = () => {
    const now = new Date().toISOString();
    const thisYear = new Date().getFullYear();
    return [
      { id: "child-yacine", parentId: "usr-parent", firstName: "Yacine", lastName: "Bouzidi", birthDate: `${thisYear - 6}-04-12`, sex: "M", weight: "21 kg", bloodType: "O+", notes: "Allergie légère aux arachides.", createdAt: now },
      { id: "child-lina", parentId: "usr-parent", firstName: "Lina", lastName: "Bouzidi", birthDate: `${thisYear - 3}-09-03`, sex: "F", weight: "14 kg", bloodType: "A+", notes: "", createdAt: now },
      { id: "child-nour", parentId: "usr-parent2", firstName: "Nour", lastName: "Belaïd", birthDate: `${thisYear - 2}-01-22`, sex: "F", weight: "12 kg", bloodType: "B+", notes: "", createdAt: now }
    ];
  };

  const buildSlots = (users) => {
    const slots = [];
    const doctors = users.filter((u) => u.role === "pediatre" && u.status === "active" && u.visible);
    const today = U.startOfDay(new Date());
    doctors.forEach((doc) => {
      for (let offset = 0; offset < 21; offset++) {
        const date = U.addDays(today, offset);
        const iso = U.isoDate(date);
        const schedule = (doc.schedules || []).find((s) => s.day === date.getDay());
        if (!schedule || !schedule.open) continue;
        schedule.slots.forEach((time) => {
          slots.push({
            id: `slot-${doc.id}-${iso}-${time.replace(":", "")}`,
            pediatreId: doc.id,
            date: iso,
            heure: time,
            status: "open",
            rdvId: null,
            createdAt: new Date().toISOString()
          });
        });
      }
    });
    return slots;
  };

  const buildDemoActivity = (slots, users) => {
    const rand = mulberry(20261213);
    const appointments = [];
    const evaluations = [];
    const notifications = [];
    const today = U.startOfDay(new Date());
    const nowIso = new Date().toISOString();
    const doctors = users.filter((u) => u.role === "pediatre" && u.status === "active");
    const byId = (id) => users.find((u) => u.id === id);
    const bookSlot = (pediatreId, date, heure) => {
      const slot = slots.find((s) => s.pediatreId === pediatreId && s.date === date && s.heure === heure);
      return slot || null;
    };
    const createAppt = ({ parentId, enfantId, pediatreId, date, heure, status, childName, parentName, phone, motif, fee, code, completed }) => {
      const doc = byId(pediatreId);
      const slot = bookSlot(pediatreId, date, heure);
      const id = U.uid("rdv");
      if (slot) { slot.status = "booked"; slot.rdvId = id; }
      appointments.push({
        id, code: code || U.verificationCode(),
        parentId: parentId || "", enfantId: enfantId || "", pediatreId,
        secretaireId: (byId("usr-sec2") || {}).id || null,
        date, heure, motif: motif || "Consultation de suivi", status,
        source: parentId ? "parent" : "secretaire",
        childName, parentName, docteurName: `Dr. ${doc.firstName} ${doc.lastName}`,
        clinic: doc.clinic, phone: phone || "", fee: fee != null ? fee : doc.fee,
        createdAt: new Date(Date.now() - Math.floor(rand() * 6) * 86400000).toISOString(),
        updatedAt: nowIso,
        completedAt: completed ? `${date}T${heure}:00` : null
      });
      return appointments[appointments.length - 1];
    };

    /* --- Rendez-vous à venir du parent de démonstration --- */
    const d1 = U.isoDate(U.addDays(today, 2));
    const d2 = U.isoDate(U.addDays(today, 4));
    const a1 = createAppt({ parentId: "usr-parent", enfantId: "child-yacine", pediatreId: "doc-amine", date: d1, heure: "09:30", status: "confirmed", childName: "Yacine Bouzidi", parentName: "Amina Bouzidi", phone: "0551 23 45 67", motif: "Contrôle de croissance et vaccination", code: "PC-DEMO-4K7M" });
    const a2 = createAppt({ parentId: "usr-parent", enfantId: "child-lina", pediatreId: "doc-sara", date: d2, heure: "14:30", status: "pending", childName: "Lina Bouzidi", parentName: "Amina Bouzidi", phone: "0551 23 45 67", motif: "Consultation pour fièvre persistante", code: "PC-DEMO-8T2Q" });

    /* --- Historique : rendez-vous terminé + évaluation --- */
    const pastDate = U.isoDate(U.addDays(today, -9));
    const past = createAppt({ parentId: "usr-parent", enfantId: "child-yacine", pediatreId: "doc-yacine", date: pastDate, heure: "10:00", status: "completed", childName: "Yacine Bouzidi", parentName: "Amina Bouzidi", phone: "0551 23 45 67", motif: "Suivi du nourrisson", completed: true, code: "PC-DEMO-1Z9A" });
    evaluations.push({
      id: "eval-1", parentId: "usr-parent", parentName: "Amina Bouzidi", pediatreId: "doc-yacine",
      rendezVousId: past.id, note: 5, commentaire: "Médecin très à l'écoute, explications claires et rassurantes. Le cabinet est propre et l'accueil agréable.",
      date: new Date(Date.now() - 8 * 86400000).toISOString()
    });

    /* --- Rendez-vous annulé (historique) --- */
    createAppt({ parentId: "usr-parent", enfantId: "child-lina", pediatreId: "doc-amine", date: U.isoDate(U.addDays(today, -16)), heure: "11:00", status: "cancelled", childName: "Lina Bouzidi", parentName: "Amina Bouzidi", phone: "0551 23 45 67", motif: "Consultation", code: "PC-DEMO-6B3C" });

    /* --- Activité de démonstration pour les autres cabinets --- */
    const doctorIds = ["doc-amine", "doc-sara", "doc-yacine", "doc-nadia", "doc-karim", "doc-imane"];
    doctorIds.forEach((docId, di) => {
      for (let i = 0; i < 4; i++) {
        const offset = 1 + Math.floor(rand() * 9);
        const date = U.isoDate(U.addDays(today, offset));
        const openSlots = slots.filter((s) => s.pediatreId === docId && s.date === date && s.status === "open");
        if (!openSlots.length) continue;
        const slot = openSlots[Math.floor(rand() * openSlots.length)];
        const patient = PATIENT_SAMPLES[(di * 4 + i) % PATIENT_SAMPLES.length];
        const statuses = ["confirmed", "confirmed", "pending", "confirmed"];
        createAppt({
          pediatreId: docId, date, heure: slot.heure,
          status: statuses[i % statuses.length],
          childName: `${patient[0]} ${patient[1]}`, parentName: patient[2], phone: patient[3],
          motif: ["Consultation", "Vaccination", "Suivi de croissance", "Contrôle post-traitement"][i % 4]
        });
      }
      /* un patient terminé la semaine passée */
      const pastDay = U.isoDate(U.addDays(today, -(2 + di)));
      const doc = byId(docId);
      createAppt({
        pediatreId: docId, date: pastDay, heure: "09:00", status: "completed",
        childName: `${PATIENT_SAMPLES[di][0]} ${PATIENT_SAMPLES[di][1]}`,
        parentName: PATIENT_SAMPLES[di][2], phone: PATIENT_SAMPLES[di][3],
        motif: "Consultation", fee: doc.fee, completed: true
      });
    });

    /* --- Évaluations de démonstration --- */
    const reviews = [
      { pediatreId: "doc-amine", note: 5, name: "Karim Hadj", text: "Un pédiatre patient et très professionnel. Mon fils n'a plus peur d'aller chez le médecin !" },
      { pediatreId: "doc-amine", note: 4, name: "Samira Belaïd", text: "Bon accueil, temps d'attente raisonnable. Explications détaillées sur le traitement." },
      { pediatreId: "doc-amine", note: 5, name: "Mohamed Cherifi", text: "Suivi sérieux depuis la naissance de notre fille. Nous recommandons vivement." },
      { pediatreId: "doc-sara", note: 5, name: "Hafida Zerrouki", text: "Docteure très douce avec les enfants, elle prend le temps d'écouter les parents." },
      { pediatreId: "doc-sara", note: 5, name: "Leila Tounsi", text: "Conseils précieux pour la diversification alimentaire. Merci beaucoup !" },
      { pediatreId: "doc-yacine", note: 5, name: "Sofiane Benamara", text: "Excellent néonatologue, rassurant et disponible. Un vrai soutien après la naissance." },
      { pediatreId: "doc-nadia", note: 4, name: "Yamina Aissaoui", text: "Bilan allergologique complet et bien expliqué. Cabinet moderne." },
      { pediatreId: "doc-nadia", note: 5, name: "Amine Kadri", text: "Enfin un médecin qui prend le temps d'expliquer chaque étape du traitement." },
      { pediatreId: "doc-karim", note: 5, name: "Kheira Merzouk", text: "Problème digestif de mon fils résolu après des mois d'errance. Merci docteur." },
      { pediatreId: "doc-imane", note: 4, name: "Farouk Bendjelloul", text: "Bonne prise en charge du suivi neurologique, rendez-vous ponctuels." }
    ];
    reviews.forEach((r, i) => {
      evaluations.push({
        id: `eval-demo-${i + 2}`, parentId: "", parentName: r.name, pediatreId: r.pediatreId,
        rendezVousId: "", note: r.note, commentaire: r.text,
        date: new Date(Date.now() - (i + 2) * 86400000 * 2).toISOString()
      });
    });

    /* --- Notifications de démonstration --- */
    const pushNotif = (userId, type, title, message, minutesAgo, read = false) => {
      notifications.push({
        id: U.uid("notif"), userId, type, title, message,
        read, createdAt: new Date(Date.now() - minutesAgo * 60000).toISOString()
      });
    };
    pushNotif("usr-parent", "appointment", "Rendez-vous confirmé", `Votre rendez-vous avec le Dr. Amine Benali est confirmé le ${U.formatDate(d1)} à 09:30.`, 180, false);
    pushNotif("usr-parent", "reminder", "Rappel de rendez-vous", `N'oubliez pas d'apporter le carnet de vaccination de Yacine le ${U.formatDate(d1)}.`, 60, false);
    pushNotif("usr-parent", "info", "Bienvenue sur PediCare", "Votre espace parent de démonstration est prêt : ajoutez vos enfants et réservez un créneau en quelques clics.", 2880, true);
    pushNotif("doc-amine", "appointment", "Nouvelle réservation", `Amina Bouzidi a réservé un créneau le ${U.formatDate(d1)} à 09:30 pour Yacine Bouzidi.`, 175, false);
    pushNotif("doc-amine", "info", "Planning de la semaine", "Votre planning de démonstration a été généré automatiquement pour les 21 prochains jours.", 3000, true);
    pushNotif("usr-sec", "appointment", "Rendez-vous du jour", "La liste des patients du jour a été actualisée.", 45, false);
    pushNotif("usr-admin", "info", "Demandes en attente", "2 demandes d'inscription de pédiatres attendent une validation.", 30, false);

    return { appointments, evaluations, notifications };
  };

  const buildSeed = () => {
    const users = buildBaseUsers();
    const children = buildChildren();
    const slots = buildSlots(users);
    const { appointments, evaluations, notifications } = buildDemoActivity(slots, users);
    return {
      version: PC.config.seedVersion,
      seededAt: new Date().toISOString(),
      users,
      children,
      slots,
      appointments,
      evaluations,
      notifications,
      messages: [
        {
          id: "msg-demo", name: "Sofiane Benamara", email: "sofiane.benamara@example.dz",
          subject: "Question sur la prise de rendez-vous",
          message: "Bonjour, est-il possible de prendre un rendez-vous pour un enfant de 6 ans vu par le Dr Benali ? Merci.",
          createdAt: new Date(Date.now() - 3 * 3600000).toISOString(), read: true
        }
      ]
    };
  };

  /* ---------- Initialisation ---------- */
  const exists = () => Boolean(localStorage.getItem(KEY));

  function seed() {
    const data = buildSeed();
    localStorage.setItem(KEY, JSON.stringify(data));
    return data;
  }

  function ensure() {
    const existing = connection.read();
    if (!existing || !Array.isArray(existing.users) || !existing.users.length) return seed();
    if (existing.version !== PC.config.seedVersion) {
      const merged = buildSeed();
      localStorage.setItem(KEY, JSON.stringify(merged));
      return merged;
    }
    return existing;
  }

  function reset() {
    connection.clear();
    localStorage.removeItem(PC.config.sessionKey);
    return seed();
  }

  function snapshot() { return connection.read() || {}; }
  function stats() {
    const data = snapshot();
    const size = new Blob([JSON.stringify(data)]).size;
    return {
      users: (data.users || []).length,
      children: (data.children || []).length,
      slots: (data.slots || []).length,
      appointments: (data.appointments || []).length,
      evaluations: (data.evaluations || []).length,
      notifications: (data.notifications || []).length,
      messages: (data.messages || []).length,
      sizeLabel: size > 1024 * 1024 ? `${(size / 1024 / 1024).toFixed(2)} Mo` : `${Math.round(size / 1024)} Ko`,
      seededAt: data.seededAt
    };
  }

  ensure();

  return {
    connection, repositories, repos: repositories, bus, seed, ensure, reset, snapshot, stats,
    DEMO_PASSWORD, PATIENT_SAMPLES
  };
})();
