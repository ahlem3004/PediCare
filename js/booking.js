/* ==========================================================================
   PediCare — booking.js
   Parcours de réservation (cas d'utilisation « Réserver un créneau ») :
     1. Pédiatre → 2. Enfant → 3. Date & heure → 4. Récapitulatif → confirmation
   Vérification de disponibilité, code de vérification, fiche PDF, localStorage.
   ========================================================================== */
PC.booking = (() => {
  const U = PC.util;
  const icon = PC.icon;

  const state = {
    doctorId: "",
    childId: "",
    childDraft: null,
    date: "",
    time: "",
    motif: "Consultation générale",
    step: 1,
    created: null
  };

  let user = null;
  let children = [];

  const GUEST_ORDER = [1, 3, 4];
  const order = () => (user ? [1, 2, 3, 4] : GUEST_ORDER);
  const stepIndex = () => Math.max(0, order().indexOf(state.step));
  const stepCount = () => order().length;

  const MOTIFS = [
    "Consultation générale", "Contrôle de croissance", "Vaccination",
    "Fièvre / infection", "Suivi digestif", "Bilan allergologique", "Suivi neurologique", "Autre"
  ];

  /* ------------------------- Rendu global ------------------------- */
  let containerId = "bookingRoot";
  let onCompleted = null;

  function render() {
    const mount = document.getElementById(containerId);
    if (!mount) return;
    mount.innerHTML = `
      <div class="booking-layout">
        <div class="wizard-card">
          ${renderSteps()}
          <div class="wizard-body" id="wizardBody"></div>
          <div class="wizard-foot" id="wizardFoot"></div>
        </div>
        <aside>
          <div class="summary-card" id="summaryCard"></div>
        </aside>
      </div>`;
    renderStep();
    renderSummary();
    PC.icons();
  }

  function mount(opts = {}) {
    containerId = opts.containerId || "bookingRoot";
    user = opts.user !== undefined ? opts.user : PC.auth.current();
    if (user && user.role === "parent") children = PC.Children.forParent(user.id);
    else children = [];
    if (opts.doctorId && PC.pediatricians.find(opts.doctorId)) {
      state.doctorId = opts.doctorId;
      state.step = opts.step || 2;
    }
    if (opts.date && /^\d{4}-\d{2}-\d{2}$/.test(opts.date)) state.date = opts.date;
    if (opts.childId) state.childId = opts.childId;
    onCompleted = opts.onCompleted || null;
    state.created = null;
    render();
  }

  /** Resynchronise l'utilisateur et ses enfants (après connexion/déconnexion ou ajout). */
  function syncContext(userObject) {
    user = userObject !== undefined ? userObject : PC.auth.current();
    children = user && user.role === "parent" ? PC.Children.forParent(user.id) : [];
    return { user, children };
  }

  function renderSteps() {
    const labels = ["Pédiatre", "Enfant", "Date & heure", "Confirmation"];
    const seq = order();
    const currentIndex = stepIndex();
    return `<div class="wizard-steps" role="list">
      ${seq.map((n, i) => {
        const cls = state.created ? "is-done" : i === currentIndex ? "is-active" : i < currentIndex ? "is-done" : "";
        return `<button class="wizard-step ${cls}" ${state.created || i >= currentIndex ? "disabled" : `data-goto="${n}"`} role="listitem">
            <span class="ws-num">${i < currentIndex || state.created ? "✓" : i + 1}</span><span class="ws-label">${labels[n - 1]}</span>
          </button>${i < seq.length - 1 ? `<span class="wizard-step-sep"></span>` : ""}`;
      }).join("")}
    </div>`;
  }

  function footButtons({ back = true, next = true, nextLabel = "Continuer", nextIcon = "arrow-right", disabled = false, nextId = "wizardNext" } = {}) {
    const backTarget = stepIndex() > 0 ? `<button class="btn btn-outline" data-back>${icon("arrow-left")} Retour</button>` : `<a class="btn btn-outline" href="doctors.html">${icon("arrow-left")} Annuler</a>`;
    return `${back ? backTarget : "<span></span>"}
      <div class="flex items-center gap-12" style="display:flex;align-items:center;gap:10px">
        <span class="wizard-progress-text">Étape ${Math.min(stepIndex() + 1, stepCount())} sur ${stepCount()}</span>
        ${next ? `<button class="btn btn-primary" id="${nextId}" ${disabled ? "disabled" : ""}>${icon(nextIcon)} ${nextLabel}</button>` : ""}
      </div>`;
  }

  function renderStep() {
    const body = document.getElementById("wizardBody");
    const foot = document.getElementById("wizardFoot");
    if (!body) return;

    if (state.created) {
      body.innerHTML = renderSuccess();
      foot.innerHTML = "";
      bindSuccess();
      PC.icons();
      return;
    }

    if (state.step === 1) {
      const doctors = PC.pediatricians.publicList();
      body.innerHTML = `
        <h3 class="wizard-title">Choisissez votre pédiatre</h3>
        <p class="wizard-sub">Tous les profils sont des données de démonstration. Sélectionnez le praticien souhaité pour continuer.</p>
        <div class="choice-grid" role="list">
          ${doctors.map((d) => `
            <button class="choice-card ${state.doctorId === d.id ? "is-selected" : ""}" data-doctor="${d.id}" role="listitem">
              <span class="cc-check">${icon("check")}</span>
              ${PC.ui.avatar(d, "avatar", d.photo)}
              <span>
                <b>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b>
                <small>${U.esc(d.specialty)} · ${U.esc(d.district)}</small>
                <small>${U.money(d.fee)} · ${d.experience} ans</small>
              </span>
            </button>`).join("")}
        </div>`;
      foot.innerHTML = footButtons({ back: true, next: true, nextLabel: "Continuer", disabled: !state.doctorId });
      body.querySelectorAll("[data-doctor]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.doctorId = btn.getAttribute("data-doctor");
          state.date = "";
          state.time = "";
          render();
        });
      });
    }

    if (state.step === 2) {
      if (!user) {
        state.step = 3;
        render();
        return;
      }
      body.innerHTML = `
        <h3 class="wizard-title">Pour quel enfant ?</h3>
        <p class="wizard-sub">Sélectionnez l'enfant concerné par la consultation ou ajoutez-en un nouveau.</p>
        <div class="child-grid mt-24">
          ${children.map((c) => `
            <button class="choice-card ${state.childId === c.id ? "is-selected" : ""}" data-child="${c.id}" style="display:block">
              <span class="cc-check">${icon("check")}</span>
              <span style="display:flex;gap:12px;align-items:center">
                <span class="child-avatar">${icon("baby")}</span>
                <span style="text-align:left">
                  <b>${U.esc(c.firstName)} ${U.esc(c.lastName)}</b>
                  <small>${U.ageFromBirth(c.birthDate)} · ${c.sex === "F" ? "Fille" : "Garçon"}</small>
                  <small>${U.esc(c.bloodType || "Groupe non renseigné")}</small>
                </span>
              </span>
            </button>`).join("")}
          <button class="child-add" data-add-child>${icon("plus")}<span>Ajouter un enfant</span></button>
        </div>
        <p class="field-hint mt-16">${icon("info")} Les informations médicales saisies restent dans votre navigateur (démonstration).</p>`;
      foot.innerHTML = footButtons({ next: true, disabled: !state.childId });
      body.querySelectorAll("[data-child]").forEach((btn) => {
        btn.addEventListener("click", () => { state.childId = btn.getAttribute("data-child"); render(); });
      });
      const add = body.querySelector("[data-add-child]");
      if (add) add.addEventListener("click", () => childForm(null, () => { render(); }));
    }

    if (state.step === 3) {
      const days = PC.planning.upcomingDays(state.doctorId, 14);
      if (!state.date) {
        const firstOpen = days.find((d) => d.open.length);
        state.date = firstOpen ? firstOpen.date : days[0].date;
      }
      const dayInfo = days.find((d) => d.date === state.date) || days[0];
      body.innerHTML = `
        <h3 class="wizard-title">Choisissez une date et une heure</h3>
        <p class="wizard-sub">Les créneaux rayés sont déjà réservés. La disponibilité est vérifiée à l'instant de la confirmation.</p>
        <div class="slot-date-strip mt-16">
          ${days.map((d) => `
            <button class="slot-date ${d.date === state.date ? "is-selected" : ""} ${d.open.length ? "" : "is-full"}" data-date="${d.date}">
              <small>${d.weekdayShort}</small>
              <b>${d.dayNumber}</b>
              <span>${d.open.length ? `${d.open.length} libre${d.open.length > 1 ? "s" : ""}` : "complet"}</span>
            </button>`).join("")}
        </div>
        <div class="slot-time-grid">
          ${dayInfo.total ? dayInfo.open.concat(dayInfo.booked).sort((a, b) => a.heure.localeCompare(b.heure)).map((s) => {
            const busy = s.status === "booked";
            const selected = state.time === s.heure && !busy;
            return `<button class="slot-time ${busy ? "is-busy" : ""} ${selected ? "is-selected" : ""}" ${busy ? "disabled" : `data-time="${s.heure}"`}>${s.heure}</button>`;
          }).join("") : `<p class="text-muted" style="font-size:13px;grid-column:1/-1">Aucun créneau pour cette journée. Choisissez une autre date.</p>`}
        </div>
        <div class="slot-legend">
          <span><i style="background:var(--blue-600)"></i> Sélectionné</span>
          <span><i style="background:#fff;border:1.5px solid var(--line-strong)"></i> Disponible</span>
          <span><i style="background:#f1f5f9"></i> Déjà réservé</span>
        </div>
        ${user ? "" : `<div class="slot-guest-details mt-24">${renderChildGuest()}</div>`}`;
      foot.innerHTML = footButtons({ next: true, disabled: !state.time });
      body.querySelectorAll("[data-date]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.date = btn.getAttribute("data-date");
          state.time = "";
          render();
        });
      });
      body.querySelectorAll("[data-time]").forEach((btn) => {
        btn.addEventListener("click", () => {
          state.time = btn.getAttribute("data-time");
          body.querySelectorAll(".slot-time").forEach((b) => b.classList.remove("is-selected"));
          btn.classList.add("is-selected");
          document.getElementById("wizardNext").disabled = false;
          renderSummary();
        });
      });

      /* Préremplissage des informations patient pour un visiteur (aller-retour entre étapes) */
      if (!user) {
        const draft = state.childDraft || {};
        const [pFirst = "", ...pRest] = String(draft.parentName || "").split(" ");
        const fill = { guestChildFirst: draft.firstName, guestChildLast: draft.lastName, guestChildBirth: draft.birthDate,
          guestParentFirst: pFirst, guestParentLast: pRest.join(" "), guestPhone: draft.phone, guestEmail: draft.email };
        Object.entries(fill).forEach(([id, value]) => {
          const el = document.getElementById(id);
          if (el && value) el.value = value;
        });
        const sexEl = document.getElementById("guestChildSex");
        if (sexEl && draft.sex) sexEl.value = draft.sex;
        /* Sans créneau choisi, le bouton reste bloqué même si les champs sont remplis */
        const nextBtn = document.getElementById("wizardNext");
        if (nextBtn) nextBtn.disabled = !state.time;
      }
    }

    if (state.step === 4) {
      const doctor = PC.pediatricians.find(state.doctorId);
      const child = children.find((c) => c.id === state.childId);
      const draft = state.childDraft;
      body.innerHTML = `
        <h3 class="wizard-title">Vérifiez et confirmez</h3>
        <p class="wizard-sub">Relisez les informations puis confirmez votre rendez-vous. Un code unique et une fiche PDF seront générés.</p>
        <div class="recap-grid mt-24">
          <div class="recap-item"><small>Pédiatre</small><b>Dr. ${U.esc(doctor.firstName)} ${U.esc(doctor.lastName)}</b></div>
          <div class="recap-item"><small>Spécialité</small><b>${U.esc(doctor.specialty)}</b></div>
          <div class="recap-item"><small>Enfant</small><b>${child ? `${U.esc(child.firstName)} ${U.esc(child.lastName)}` : draft ? `${U.esc(draft.firstName)} ${U.esc(draft.lastName)}` : "—"}</b></div>
          <div class="recap-item"><small>Parent</small><b>${U.esc(user ? user.fullName : draft ? draft.parentName : "—")}</b></div>
          <div class="recap-item"><small>Date</small><b>${U.formatDate(state.date)}</b></div>
          <div class="recap-item"><small>Heure</small><b>${state.time}</b></div>
          <div class="recap-item"><small>Cabinet</small><b>${U.esc(doctor.clinic)}</b></div>
          <div class="recap-item"><small>Tarif indicatif</small><b>${U.money(doctor.fee)}</b></div>
        </div>
        <div class="field mt-24">
          <label for="bookingMotif">Motif de consultation</label>
          <select id="bookingMotif">${MOTIFS.map((m) => `<option ${m === state.motif ? "selected" : ""}>${m}</option>`).join("")}</select>
        </div>
        <div class="notice-bar mt-16">${icon("info")} La disponibilité sera revérifiée à la confirmation. Les données de démonstration sont enregistrées dans le navigateur.</div>`;
      foot.innerHTML = footButtons({ next: true, nextLabel: "Confirmer le rendez-vous", nextIcon: "calendar-check", nextId: "wizardConfirm" });
      const motif = document.getElementById("bookingMotif");
      if (motif) motif.addEventListener("change", () => { state.motif = motif.value; renderSummary(); });
    }

    bindFoot();
    PC.icons();
  }

  function renderChildGuest() {
    return `
      <h3 class="wizard-title">Renseignez les informations du patient</h3>
      <p class="wizard-sub">Pour enregistrer ce rendez-vous dans votre espace et conserver l'historique, créez votre compte parent — ou fournissez les informations ci-dessous.</p>
      <form class="form-grid mt-16" id="guestDetailsForm" novalidate>
        <div class="field"><label for="guestChildFirst">Prénom de l'enfant <span class="req">*</span></label><input id="guestChildFirst" name="guestChildFirst" placeholder="Prénom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestChildLast">Nom de l'enfant <span class="req">*</span></label><input id="guestChildLast" name="guestChildLast" placeholder="Nom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestChildBirth">Date de naissance <span class="req">*</span></label><input id="guestChildBirth" type="date" placeholder="jj/mm/aaaa"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestChildSex">Sexe</label><select id="guestChildSex"><option value="M">Garçon</option><option value="F">Fille</option></select></div>
        <div class="field"><label for="guestParentLast">Nom du parent <span class="req">*</span></label><input id="guestParentLast" name="guestParentLast" placeholder="Votre nom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestParentFirst">Prénom du parent <span class="req">*</span></label><input id="guestParentFirst" name="guestParentFirst" placeholder="Votre prénom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestPhone">Téléphone <span class="req">*</span></label><input id="guestPhone" name="guestPhone" type="tel" placeholder="0550 12 34 56"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="guestEmail">E-mail</label><input id="guestEmail" name="guestEmail" type="email" placeholder="vous@exemple.dz"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
      </form>
      <div class="notice-bar mt-16">${icon("info")} Sans compte, vous pourrez télécharger la fiche PDF immédiatement, mais le rendez-vous ne sera pas conservé dans un tableau de bord.</div>`;
  }

  /**
   * Valide le formulaire visiteur de l'étape 3 et mémorise le brouillon d'enfant.
   * Retourne true si tout est valide.
   */
  function collectGuestDraft() {
    const ids = ["guestChildFirst", "guestChildLast", "guestParentLast", "guestParentFirst", "guestPhone", "guestEmail", "guestChildBirth"];
    const form = document.getElementById("guestDetailsForm");
    if (!form) return Boolean(state.childDraft);

    const rules = [
      { name: "guestChildFirst", required: true },
      { name: "guestChildLast", required: true },
      { name: "guestChildBirth", required: true, checks: [PC.ui.rules.birthDate] },
      { name: "guestParentLast", required: true },
      { name: "guestParentFirst", required: true },
      { name: "guestPhone", required: true, checks: [PC.ui.rules.phone] },
      { name: "guestEmail", required: false, checks: [PC.ui.rules.email] }
    ];
    const result = PC.ui.validate(form, rules);
    if (!result.ok) {
      PC.ui.toast("Complétez les informations du patient pour continuer.", "error");
      const first = form.querySelector(".field.has-error input, .field.has-error select");
      if (first) first.focus();
      return false;
    }
    const sex = document.getElementById("guestChildSex");
    state.childDraft = {
      firstName: result.values.guestChildFirst.trim(),
      lastName: result.values.guestChildLast.trim(),
      birthDate: result.values.guestChildBirth,
      sex: sex ? sex.value : "M",
      parentName: `${result.values.guestParentFirst.trim()} ${result.values.guestParentLast.trim()}`.trim(),
      phone: result.values.guestPhone,
      email: (result.values.guestEmail || "").trim()
    };
    renderSummary();
    return true;
  }

  function bindFoot() {
    const body = document.getElementById("wizardBody");
    document.querySelectorAll("[data-back]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const idx = stepIndex();
        state.step = order()[Math.max(0, idx - 1)];
        if (state.step < 3) state.time = "";
        render();
      });
    });
    document.querySelectorAll("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = Number(btn.getAttribute("data-goto"));
        const targetIndex = order().indexOf(target);
        if (targetIndex > -1 && targetIndex < stepIndex()) { state.step = target; render(); }
      });
    });
    const next = document.getElementById("wizardNext");
    if (next && !next.dataset.bound) {
      next.dataset.bound = "1";
      next.addEventListener("click", () => {
        if (state.step === 3 && !user && !collectGuestDraft()) return;
        if (state.step !== 4) { state.step = user ? state.step + 1 : 4; render(); }
      });
    }
    const confirm = document.getElementById("wizardConfirm");
    if (confirm) confirm.addEventListener("click", confirmBooking);
  }

  /* ------------------------- Panneau récapitulatif ------------------------- */
  function renderSummary() {
    const mount = document.getElementById("summaryCard");
    if (!mount) return;
    const doctor = state.doctorId ? PC.pediatricians.find(state.doctorId) : null;
    const child = children.find((c) => c.id === state.childId);
    const draft = state.childDraft;
    const rows = [
      ["Pédiatre", doctor ? `Dr. ${doctor.firstName} ${doctor.lastName}` : null, "stethoscope"],
      ["Cabinet", doctor ? doctor.clinic : null, "map-pin"],
      ["Enfant", child ? `${child.firstName} ${child.lastName} (${U.ageFromBirth(child.birthDate)})` : draft ? `${draft.firstName} ${draft.lastName}` : null, "baby"],
      ["Parent", user ? user.fullName : draft ? draft.parentName : null, "user-round"],
      ["Date", state.date ? `${U.weekday(state.date)} ${U.formatDate(state.date)}` : null, "calendar-days"],
      ["Heure", state.time || null, "clock"],
      ["Motif", state.motif, "clipboard-list"]
    ];
    mount.innerHTML = `
      <div class="summary-head">
        <h3>${icon("clipboard-check")} Votre rendez-vous</h3>
        <p>Récapitulatif de la réservation de démonstration</p>
      </div>
      <div class="summary-body">
        <dl style="display:grid;gap:11px;margin:0">
          ${rows.map(([label, value, ic]) => `
            <div class="summary-row ${value ? "" : "is-missing"}">
              <dt style="display:flex;align-items:center;gap:6px">${icon(ic)} ${label}</dt>
              <dd>${value ? U.esc(value) : "—"}</dd>
            </div>`).join("")}
        </dl>
      </div>
      <div class="summary-total">
        <small>Tarif indicatif de la consultation</small>
        <b>${doctor ? U.money(doctor.fee) : "—"}</b>
      </div>
      <div class="summary-note">${icon("shield-check")} Le créneau est réservé de façon définitive à la confirmation. Un code de vérification unique et une fiche PDF seront générés automatiquement.</div>`;
    PC.icons();
  }

  /* ------------------------- Confirmation ------------------------- */
  function confirmBooking() {
    if (!user && !state.childDraft) {
      const body = document.getElementById("wizardBody");
      const draftForm = document.createElement("form");
      ["guestChildFirst", "guestChildLast", "guestParentLast", "guestParentFirst", "guestPhone", "guestEmail", "guestChildBirth"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) { el.name = id; draftForm.appendChild(el); }
      });
      const sex = document.getElementById("guestChildSex");
      const result = PC.ui.validate(draftForm, [
        { name: "guestChildFirst", required: true },
        { name: "guestChildLast", required: true },
        { name: "guestChildBirth", required: true, checks: [PC.ui.rules.birthDate] },
        { name: "guestParentLast", required: true },
        { name: "guestParentFirst", required: true },
        { name: "guestPhone", required: true, checks: [PC.ui.rules.phone] },
        { name: "guestEmail", required: false, checks: [PC.ui.rules.email] }
      ]);
      ["guestChildFirst", "guestChildLast", "guestParentLast", "guestParentFirst", "guestPhone", "guestEmail", "guestChildBirth"].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.parentNode === draftForm) document.getElementById("wizardBody").appendChild(el);
      });
      if (!result.ok) {
        PC.ui.toast("Complétez les informations du patient pour confirmer le rendez-vous.", "error");
        return;
      }
      state.childDraft = {
        firstName: result.values.guestChildFirst.trim(),
        lastName: result.values.guestChildLast.trim(),
        birthDate: result.values.guestChildBirth,
        sex: sex ? sex.value : "M",
        parentName: `${result.values.guestParentFirst.trim()} ${result.values.guestParentLast.trim()}`,
        phone: result.values.guestPhone,
        email: result.values.guestEmail
      };
    }
    const btn = document.getElementById("wizardConfirm");
    if (btn) { btn.disabled = true; btn.innerHTML = `<span class="spinner"></span> Confirmation…`; }

    setTimeout(async () => {
      /* Le parcours invité n'est plus autorisé : réserver exige un compte parent
         afin que le rendez-vous soit rattaché à une identité serveur vérifiée. */
      if (!user) {
        if (btn) { btn.disabled = false; btn.innerHTML = `${icon("calendar-check")} Confirmer le rendez-vous`; PC.icons(); }
        PC.ui.open({
          size: "sm",
          title: "Un compte est nécessaire",
          body: `<div class="confirm-box">
              <div class="confirm-ic">${icon("user-round-check")}</div>
              <p>Pour garantir la traçabilité des rendez-vous, la réservation se fait depuis un compte parent. La création prend moins d'une minute et vos réservations sont conservées dans votre espace.</p>
            </div>`,
          foot: `<a class="btn btn-outline" href="register.html?role=parent">Créer un compte</a>
                 <a class="btn btn-primary" href="login.html?next=book.html${state.doctorId ? `%3Fdoctor%3D${encodeURIComponent(state.doctorId)}` : ""}">Se connecter</a>`
        });
        return;
      }

      const result = await PC.remote.book({
        pediatreId: state.doctorId,
        enfantId: state.childId || "",
        date: state.date,
        heure: state.time,
        motif: state.motif,
        childName: state.childDraft ? `${state.childDraft.firstName} ${state.childDraft.lastName}` : "",
        parentName: state.childDraft ? state.childDraft.parentName : "",
        phone: state.childDraft ? state.childDraft.phone : ""
      });

      if (!result.ok) {
        if (btn) { btn.disabled = false; btn.innerHTML = `${icon("calendar-check")} Confirmer le rendez-vous`; PC.icons(); }
        PC.ui.toast(result.error, "error", "Créneau indisponible");
        state.created = null;
        state.time = "";
        state.step = 3;
        /* Le créneau vient d'être pris : on recharge l'agenda réel du cabinet. */
        if (result.code === "CONFLICT" || result.status === 409) await PC.apiBridge.hydrateSlots();
        render();
        return;
      }

      state.created = result.appointment;
      render();
      PC.ui.toast(
        result.appointment.status === "confirmed"
          ? "Rendez-vous confirmé ! Votre fiche PDF est prête."
          : "Rendez-vous enregistré. Le cabinet doit le confirmer.",
        "success", "Réservation réussie"
      );
    }, 320);
  }

  function renderSuccess() {
    const appt = state.created;
    const doctor = PC.pediatricians.find(appt.pediatreId);
    const pending = appt.status === "pending";
    return `
      <div class="success-panel">
        <div class="success-icon">${icon("check")}</div>
        <h3>${pending ? "Votre rendez-vous est enregistré" : "Votre rendez-vous est confirmé"}</h3>
        <p>${pending
          ? "Le cabinet doit confirmer le créneau ; vous recevrez une notification dès sa validation. Le code de vérification ci-dessous reste valable."
          : "Un code de vérification unique a été généré. Présentez cette fiche (ou le code) au secrétariat du cabinet le jour de la consultation."}</p>
        <div class="code-display">
          <div>
            <small>Code de vérification</small>
            <b>${U.esc(appt.code)}</b>
          </div>
          <button class="btn btn-outline btn-sm" data-copy="${U.esc(appt.code)}">${icon("copy")} Copier</button>
        </div>
        <div class="recap-grid">
          <div class="recap-item"><small>Enfant</small><b>${U.esc(appt.childName)}</b></div>
          <div class="recap-item"><small>Parent</small><b>${U.esc(appt.parentName)}</b></div>
          <div class="recap-item"><small>Pédiatre</small><b>${U.esc(appt.docteurName)}</b></div>
          <div class="recap-item"><small>Cabinet</small><b>${U.esc(appt.clinic)}</b></div>
          <div class="recap-item"><small>Date</small><b>${U.weekday(appt.date)} ${U.formatDate(appt.date)}</b></div>
          <div class="recap-item"><small>Heure</small><b>${U.esc(appt.heure)}</b></div>
        </div>
        <div class="success-actions">
          <button class="btn btn-primary" id="downloadPdf">${icon("download")} Télécharger la fiche PDF</button>
          <button class="btn btn-outline" id="previewPdf">${icon("file-search")} Aperçu du document</button>
          <button class="btn btn-soft" id="goMySpace">${icon("layout-dashboard")} Mon espace</button>
          <a class="btn btn-ghost" href="doctors.html">${icon("calendar-plus")} Nouveau rendez-vous</a>
        </div>

      </div>`;
  }

  function bindSuccess() {
    const appt = state.created;
    if (!appt) return;
    const doctor = PC.pediatricians.find(appt.pediatreId) || PC.db.repositories.users.find(appt.pediatreId);
    const child = PC.db.repositories.children.find(appt.enfantId);
    const parent = PC.db.repositories.users.find(appt.parentId);
    const download = document.getElementById("downloadPdf");
    if (download) download.addEventListener("click", () => {
      try {
        const file = PC.pdf.download({ appointment: appt, doctor, child, parent });
        PC.ui.toast(`Document téléchargé : ${file}`, "success", "Fiche PDF");
      } catch (e) {
        PC.ui.toast(e.message, "error", "PDF indisponible");
      }
    });
    const mySpace = document.getElementById("goMySpace");
    if (mySpace) mySpace.addEventListener("click", () => {
      if (typeof onCompleted === "function") onCompleted(appt);
      else window.location.href = `${appt.parentId ? "dashboard-parent.html#appointments" : "dashboard-parent.html"}`;
    });
    const preview = document.getElementById("previewPdf");
    if (preview) preview.addEventListener("click", () => {
      PC.ui.open({
        title: "Aperçu de la fiche de confirmation",
        subtitle: `Référence ${appt.code} — document de démonstration généré par jsPDF`,
        size: "lg",
        body: `<div class="pdf-preview-wrap"><iframe id="pdfFrame" style="width:100%;max-width:640px;height:70vh;border:0;border-radius:8px;box-shadow:var(--shadow-lg);background:#fff" title="Aperçu PDF"></iframe></div>`,
        foot: `<button class="btn btn-outline" data-modal-close>Fermer</button><button class="btn btn-primary" id="modalDownload">${icon("download")} Télécharger le PDF</button>`
      });
      try {
        const doc = PC.pdf.build({ appointment: appt, doctor, child, parent });
        const url = doc.output("bloburl");
        const frame = document.getElementById("pdfFrame");
        if (frame) frame.src = url;
      } catch (e) {
        const frame = document.getElementById("pdfFrame");
        if (frame) frame.outerHTML = `<div class="form-alert form-alert--error show">${icon("circle-alert")}<span>${U.esc(e.message)}</span></div>`;
      }
      const md = document.getElementById("modalDownload");
      if (md) md.addEventListener("click", () => {
        try { PC.pdf.download({ appointment: appt, doctor, child, parent }); PC.ui.toast("Fiche PDF téléchargée.", "success"); }
        catch (e) { PC.ui.toast(e.message, "error"); }
      });
    });
  }

  /* ------------------------- Formulaire enfant ------------------------- */
  function childForm(child, onSaved) {
    const actor = PC.auth.current();
    const isEdit = Boolean(child);
    const dialog = PC.ui.open({
      title: isEdit ? "Modifier les informations de l'enfant" : "Ajouter un enfant",
      subtitle: "Les champs marqués d'un astérisque sont obligatoires.",
      body: `<form id="childFormBooking" class="form-grid" novalidate>
        <div class="field"><label for="cfFirst">Prénom <span class="req">*</span></label><input id="cfFirst" name="firstName" value="${U.esc(child ? child.firstName : "")}" placeholder="Prénom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="cfLast">Nom <span class="req">*</span></label><input id="cfLast" name="lastName" value="${U.esc(child ? child.lastName : (user ? user.lastName : ""))}" placeholder="Nom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="cfBirth">Date de naissance <span class="req">*</span></label><input id="cfBirth" name="birthDate" type="date" value="${U.esc(child ? child.birthDate : "")}" max="${U.todayISO()}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="cfSex">Sexe</label><select id="cfSex" name="sex"><option value="M" ${child && child.sex === "M" ? "selected" : ""}>Garçon</option><option value="F" ${child && child.sex === "F" ? "selected" : ""}>Fille</option></select></div>
        <div class="field"><label for="cfWeight">Poids (kg)</label><input id="cfWeight" name="weight" value="${U.esc(child ? child.weight : "")}" placeholder="12 kg"></div>
        <div class="field"><label for="cfBlood">Groupe sanguin</label><select id="cfBlood" name="bloodType">${PC.config.bloodTypes.map((b) => `<option ${child && child.bloodType === b ? "selected" : ""}>${b}</option>`).join("")}</select></div>
        <div class="field field--full"><label for="cfNotes">Notes médicales (allergies, suivi…)</label><textarea id="cfNotes" name="notes" rows="2" placeholder="Informations utiles pour le pédiatre">${U.esc(child ? child.notes : "")}</textarea></div>
      </form>`,
      foot: `<button class="btn btn-outline" data-modal-close>Annuler</button><button class="btn btn-primary" id="cfSave">${icon("check")} ${isEdit ? "Enregistrer" : "Ajouter l'enfant"}</button>`,
      onMount: (dialogEl) => {
        dialogEl.querySelector("#cfSave").addEventListener("click", async () => {
          const form = dialogEl.querySelector("#childFormBooking");
          const result = PC.ui.validate(form, [
            { name: "firstName", required: true },
            { name: "lastName", required: true },
            { name: "birthDate", required: true, checks: [PC.ui.rules.birthDate] }
          ]);
          if (!result.ok) return;
          if (!actor) {
            state.childDraft = {
              firstName: result.values.firstName, lastName: result.values.lastName,
              birthDate: result.values.birthDate, sex: result.values.sex,
              parentName: "", phone: "", email: ""
            };
            PC.ui.toast("Enfant ajouté au brouillon de réservation.", "success");
            dialog.close();
            if (onSaved) onSaved();
            return;
          }
          if (isEdit) {
            const updated = await PC.remote.updateChild(child.id, result.values);
            if (!updated.ok) { PC.ui.toast(updated.error, "error"); return; }
          } else {
            const created = await PC.remote.addChild(result.values);
            if (!created.ok) { PC.ui.toast(created.error, "error"); return; }
            state.childId = created.child.id;
            state.step = Math.max(state.step, 2);
            PC.ui.toast("Enfant ajouté à votre profil.", "success");
          }
          if (actor) children = PC.Children.forParent(actor.id);
          dialog.close();
          if (onSaved) onSaved();
        });
      }
    });
    return dialog;
  }

  function init() {
    const holder = document.getElementById("bookingRoot");
    if (!holder) return;
    PC.layout.init("pédiatres");
    const doctorParam = U.param("doctor");
    const dateParam = U.param("date");
    mount({ containerId: "bookingRoot", doctorId: doctorParam, date: dateParam });
    const reset = document.getElementById("resetBooking");
    if (reset) reset.addEventListener("click", () => {
      Object.assign(state, { doctorId: doctorParam || "", childId: "", date: dateParam || "", time: "", step: doctorParam ? 2 : 1, created: null });
      render();
    });
  }

  function reset(opts = {}) {
    Object.assign(state, {
      doctorId: opts.doctorId || "", childId: opts.childId || "", childDraft: null,
      date: opts.date || "", time: "", motif: "Consultation générale",
      step: opts.doctorId ? 2 : 1, created: null
    });
  }

  return { init, mount, reset, syncContext, state, childForm };
})();

document.addEventListener("DOMContentLoaded", () => PC.booking.init());
