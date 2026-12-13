/* ==========================================================================
   PediCare — entities.js
   Modèle orienté objet fidèle au diagramme de classes fourni.
     User (abstraite) → Parent · Pediatre · Secretaire · Administrateur
     Enfant · Creneau · RendezVous · Evaluation · Etablissement (cabinet)
     StatutRendezVous (énumération) · UserFactory
   ========================================================================== */
(function () {
  const U = PC.util;

  class User {
    constructor(data = {}) {
      if (new.target === User) throw new Error("User est une classe abstraite.");
      this.id = data.id || U.uid("usr");
      this.firstName = (data.firstName || "").trim();
      this.lastName = (data.lastName || "").trim();
      this.email = (data.email || "").trim().toLowerCase();
      this.passwordHash = data.passwordHash || "";
      this.phone = data.phone || "";
      this.address = data.address || "";
      this.role = data.role || "user";
      this.status = data.status || "active";
      this.createdAt = data.createdAt || new Date().toISOString();
      this.photo = data.photo || "";
      this.notifyEmail = data.notifyEmail !== false;
      this.notifySms = data.notifySms !== false;
      this.generated = Boolean(data.generated);
      this.lastLoginAt = data.lastLoginAt || null;
    }
    get fullName() { return `${this.firstName} ${this.lastName}`.trim(); }
    get displayRole() { return PC.config.roleLabels[this.role] || this.role; }
    get initials() { return U.initials(this.firstName, this.lastName); }
    get isActive() { return this.status === "active"; }
    checkPassword(password) { return U.verifyPassword(password, this.passwordHash); }
    setPassword(password) { this.passwordHash = U.hashPassword(password); return this; }
    toJSON() {
      return {
        id: this.id, firstName: this.firstName, lastName: this.lastName, email: this.email,
        passwordHash: this.passwordHash, phone: this.phone, address: this.address,
        role: this.role, status: this.status, createdAt: this.createdAt, photo: this.photo,
        notifyEmail: this.notifyEmail, notifySms: this.notifySms, generated: this.generated,
        lastLoginAt: this.lastLoginAt
      };
    }
  }

  class Parent extends User {
    constructor(data = {}) {
      super({ ...data, role: "parent" });
      this.childrenIds = data.childrenIds || [];
    }
    toJSON() { return { ...super.toJSON(), childrenIds: this.childrenIds }; }
  }

  class Pediatre extends User {
    constructor(data = {}) {
      super({ ...data, role: "pediatre" });
      this.specialty = data.specialty || "Pédiatrie générale";
      this.clinic = data.clinic || "";
      this.district = data.district || "Centre-ville";
      this.hours = data.hours || "08:30 – 16:30";
      this.bio = data.bio || "";
      this.experience = Number(data.experience || 0);
      this.inas = data.inas || "";
      this.validationStatus = data.validationStatus || "active";
      this.visible = data.visible !== false;
      this.fee = Number(data.fee || PC.config.feeDefault);
      this.languages = data.languages || ["Arabe", "Français"];
      this.schedules = data.schedules || [];
    }
    toJSON() {
      return {
        ...super.toJSON(), specialty: this.specialty, clinic: this.clinic, district: this.district,
        hours: this.hours, bio: this.bio, experience: this.experience, inas: this.inas,
        validationStatus: this.validationStatus, visible: this.visible, fee: this.fee,
        languages: this.languages, schedules: this.schedules
      };
    }
  }

  class Secretaire extends User {
    constructor(data = {}) {
      super({ ...data, role: "secretaire" });
      this.pediatreId = data.pediatreId || null;
    }
    toJSON() { return { ...super.toJSON(), pediatreId: this.pediatreId }; }
  }

  class Administrateur extends User {
    constructor(data = {}) { super({ ...data, role: "admin" }); }
    toJSON() { return super.toJSON(); }
  }

  class Enfant {
    constructor(data = {}) {
      this.id = data.id || U.uid("child");
      this.parentId = data.parentId || "";
      this.firstName = data.firstName || "";
      this.lastName = data.lastName || "";
      this.birthDate = data.birthDate || "";
      this.sex = data.sex || "F";
      this.weight = data.weight || "";
      this.bloodType = data.bloodType || "Non renseigné";
      this.notes = data.notes || "";
      this.createdAt = data.createdAt || new Date().toISOString();
    }
    get fullName() { return `${this.firstName} ${this.lastName}`.trim(); }
    get ageLabel() { return U.ageFromBirth(this.birthDate); }
    toJSON() {
      return {
        id: this.id, parentId: this.parentId, firstName: this.firstName, lastName: this.lastName,
        birthDate: this.birthDate, sex: this.sex, weight: this.weight, bloodType: this.bloodType,
        notes: this.notes, createdAt: this.createdAt
      };
    }
  }

  class Creneau {
    constructor(data = {}) {
      this.id = data.id || U.uid("slot");
      this.pediatreId = data.pediatreId || "";
      this.date = data.date || "";
      this.heure = data.heure || "";
      this.status = data.status || "open"; // open | booked
      this.rdvId = data.rdvId || null;
      this.createdAt = data.createdAt || new Date().toISOString();
    }
    get isOpen() { return this.status === "open"; }
    toJSON() {
      return { id: this.id, pediatreId: this.pediatreId, date: this.date, heure: this.heure, status: this.status, rdvId: this.rdvId, createdAt: this.createdAt };
    }
  }

  class RendezVous {
    constructor(data = {}) {
      this.id = data.id || U.uid("rdv");
      this.code = data.code || U.verificationCode();
      this.parentId = data.parentId || "";
      this.enfantId = data.enfantId || "";
      this.pediatreId = data.pediatreId || "";
      this.secretaireId = data.secretaireId || null;
      this.date = data.date || "";
      this.heure = data.heure || "";
      this.motif = data.motif || "Consultation";
      this.status = data.status || "pending"; // pending | confirmed | cancelled | completed
      this.source = data.source || "parent";  // parent | secretaire
      this.childName = data.childName || "";
      this.parentName = data.parentName || "";
      this.docteurName = data.docteurName || "";
      this.clinic = data.clinic || "";
      this.phone = data.phone || "";
      this.fee = data.fee != null ? Number(data.fee) : PC.config.feeDefault;
      this.createdAt = data.createdAt || new Date().toISOString();
      this.updatedAt = data.updatedAt || this.createdAt;
      this.completedAt = data.completedAt || null;
    }
    get dateTime() { return `${this.date} ${this.heure}`; }
    get timestamp() { return new Date(`${this.date}T${this.heure}:00`).getTime(); }
    get isPast() { return this.timestamp < Date.now(); }
    get isCancellable() { return this.status !== "cancelled" && this.status !== "completed" && this.timestamp > Date.now() + 3600000; }
    get statusLabel() { return PC.config.statusLabels[this.status] || this.status; }
    toJSON() {
      return {
        id: this.id, code: this.code, parentId: this.parentId, enfantId: this.enfantId,
        pediatreId: this.pediatreId, secretaireId: this.secretaireId, date: this.date, heure: this.heure,
        motif: this.motif, status: this.status, source: this.source, childName: this.childName,
        parentName: this.parentName, docteurName: this.docteurName, clinic: this.clinic,
        phone: this.phone, fee: this.fee, createdAt: this.createdAt, updatedAt: this.updatedAt, completedAt: this.completedAt
      };
    }
  }

  class Evaluation {
    constructor(data = {}) {
      this.id = data.id || U.uid("eval");
      this.parentId = data.parentId || "";
      this.parentName = data.parentName || "";
      this.pediatreId = data.pediatreId || "";
      this.rendezVousId = data.rendezVousId || "";
      this.note = Math.max(1, Math.min(5, Number(data.note || 5)));
      this.commentaire = data.commentaire || "";
      this.date = data.date || new Date().toISOString();
    }
    toJSON() { return { ...this }; }
  }

  /* Énumération StatutRendezVous (comme sur le diagramme de classes) */
  const StatutRendezVous = Object.freeze({
    EN_ATTENTE: "pending",
    CONFIRME: "confirmed",
    ANNULE: "cancelled",
    TERMINE: "completed"
  });

  class Etablissement {
    constructor(data = {}) {
      this.id = data.id || U.uid("cab");
      this.nom = data.nom || "Cabinet";
      this.adresse = data.adresse || "";
      this.quartier = data.quartier || "";
      this.ville = data.ville || "Tiaret";
    }
    toJSON() { return { ...this }; }
  }

  /* Fabrique d'utilisateurs (UserFactory du diagramme) */
  const UserFactory = {
    create(role, data = {}) {
      switch (role) {
        case "parent": return new Parent(data);
        case "pediatre": return new Pediatre(data);
        case "secretaire": return new Secretaire(data);
        case "admin": return new Administrateur(data);
        default: throw new Error(`Rôle inconnu : ${role}`);
      }
    },
    from(data = {}) {
      const map = { parent: Parent, pediatre: Pediatre, secretaire: Secretaire, admin: Administrateur };
      const Cls = map[data.role] || User;
      return Cls === User ? null : new Cls(data);
    }
  };

  Object.assign(PC, { User, Parent, Pediatre, Secretaire, Administrateur, Enfant, Creneau, RendezVous, Evaluation, Etablissement, StatutRendezVous, UserFactory });
})();
