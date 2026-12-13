/* ==========================================================================
   PediCare — main.js
   Page d'accueil : statistiques de démonstration, parcours, avantages,
   témoignages fictifs, formulaire de contact et actions d'authentification.
   ========================================================================== */
PC.home = (() => {
  const U = PC.util;
  const icon = PC.icon;

  const TESTIMONIALS = [
    {
      name: "Amina B.", role: "Maman de 2 enfants · Tiaret", initials: "AB", tone: "blue",
      text: "J'ai trouvé un pédiatre disponible le lendemain pour ma fille, sans passer des heures au téléphone. La fiche PDF avec le code de vérification est vraiment rassurante."
    },
    {
      name: "Karim H.", role: "Papa de Rayan, 4 ans", initials: "KH", tone: "teal",
      text: "Le rappel du rendez-vous et le suivi des créneaux du cabinet nous font gagner un temps précieux. L'interface est claire, même pour un parent pressé."
    },
    {
      name: "Samira B.", role: "Maman de Nour, 2 ans", initials: "SB", tone: "violet",
      text: "Les informations du pédiatre sont détaillées : spécialité, adresse, horaires. On sait exactement où aller et quoi apporter pour la consultation."
    }
  ];

  const STEPS = [
    {
      icon: "search", tone: "", title: "Trouvez votre pédiatre",
      text: "Recherchez par nom, par quartier ou par spécialité parmi les pédiatres de Tiaret. Consultez leur profil, leur cabinet et leurs horaires."
    },
    {
      icon: "calendar-days", tone: "teal", title: "Choisissez un créneau libre",
      text: "Le planning affiche en temps réel les créneaux disponibles et ceux déjà réservés. Vérifiez la disponibilité avant de confirmer."
    },
    {
      icon: "file-check-2", tone: "violet", title: "Recevez votre confirmation",
      text: "Un code de vérification unique est généré et une fiche PDF professionnelle est prête à télécharger pour présenter au cabinet."
    }
  ];

  const FEATURES = [
    { icon: "shield-check", title: "Créneaux contrôlés en temps réel", text: "Un créneau déjà réservé ne peut jamais être attribué deux fois : la disponibilité est vérifiée avant chaque confirmation." },
    { icon: "file-text", title: "Fiche de rendez-vous PDF", text: "Chaque confirmation génère un document professionnel avec logo, code de vérification, date, heure et adresse du cabinet." },
    { icon: "bell", title: "Notifications et rappels", text: "Les parents, pédiatres et secrétaires reçoivent des notifications internes pour chaque réservation, annulation ou validation (démonstration)." },
    { icon: "users-round", title: "Quatre espaces dédiés", text: "Parent, pédiatre, secrétaire et administrateur disposent chacun d'un tableau de bord adapté à leurs missions." },
    { icon: "star", title: "Évaluations après consultation", text: "Les parents notent le pédiatre après la consultation ; les avis contribuent à la réputation du praticien (données fictionnelles)." },
    { icon: "key-round", title: "Code de vérification", text: "Le code généré permet au secrétariat de vérifier l'identité du patient le jour du rendez-vous en quelques secondes." }
  ];

  function animatedStats() {
    const blocks = document.querySelectorAll("[data-count]");
    if (!blocks.length) return;
    const animate = (el) => {
      const target = Number(el.getAttribute("data-count"));
      const suffix = el.getAttribute("data-suffix") || "";
      const duration = 1100;
      const start = performance.now();
      const step = (now) => {
        const progress = Math.min((now - start) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = `${Math.round(target * eased)}${suffix}`;
        if (progress < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    };
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { animate(entry.target); observer.unobserve(entry.target); }
      });
    }, { threshold: 0.4 });
    blocks.forEach((b) => observer.observe(b));
  }

  function recentActivity() {
    const mount = document.getElementById("liveActivity");
    if (!mount) return;
    const doctors = PC.pediatricians.publicList().slice(0, 3);
    const appts = PC.appointments.all()
      .filter((a) => a.status === "confirmed" && a.date >= U.todayISO())
      .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure))
      .slice(0, 3);
    if (!appts.length) { mount.style.display = "none"; return; }
    mount.innerHTML = `
      <div class="panel">
        <div class="panel-head">
          <h3>${icon("activity")} Activité récente (démonstration)</h3>
          <span class="pill-demo">${icon("flask-conical")} Données simulées</span>
        </div>
        <div class="notif-list">
          ${appts.map((a) => `
            <div class="notif-item">
              <span class="notif-ic teal">${icon("calendar-check")}</span>
              <div class="notif-body">
                <b>${U.esc(a.childName)} — ${U.esc(a.docteurName)}</b>
                <p>Rendez-vous confirmé le ${U.formatDate(a.date)} à ${a.heure} · ${U.esc(a.clinic)}</p>
                <small>Code ${U.esc(a.code)}</small>
              </div>
            </div>`).join("")}
        </div>
        <div class="panel-foot" style="justify-content:space-between">
          <span class="field-hint">${doctors.length} pédiatres actifs sur la plateforme</span>
          <a class="panel-link" href="register.html">Créer un compte ${icon("arrow-right")}</a>
        </div>
      </div>`;
    PC.icons();
  }

  function contactForm() {
    const form = document.getElementById("contactForm");
    if (!form) return;
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const result = PC.ui.validate(form, [
        { name: "name", required: true },
        { name: "email", required: true, checks: [PC.ui.rules.email] },
        { name: "subject", required: true },
        { name: "message", required: true, checks: [PC.ui.rules.min(10)] }
      ]);
      if (!result.ok) return;
      PC.db.repositories.messages.insert({
        name: result.values.name, email: result.values.email,
        subject: result.values.subject, message: result.values.message,
        read: false, createdAt: new Date().toISOString()
      });
      const admins = PC.db.repositories.users.filter((u) => u.role === "admin");
      admins.forEach((admin) => PC.Notifications.push(admin.id, {
        type: "info", title: "Nouveau message de contact",
        message: `${result.values.name} : ${result.values.subject}`
      }));
      form.reset();
      PC.ui.clearErrors(form);
      PC.ui.toast("Votre message a bien été enregistré (démonstration). L'équipe vous répondra rapidement.", "success", "Message envoyé");
      const note = form.querySelector("[data-contact-note]");
      if (note) note.textContent = "Message enregistré dans la boîte de démonstration de l'administrateur.";
    });
  }

  function mobileFindButtons() {
    document.querySelectorAll("[data-open]").forEach((btn) => {
      const target = btn.getAttribute("data-open");
      btn.addEventListener("click", () => {
        if (target === "login") window.location.href = "doctors.html";
      });
    });
  }

  function liveDateLabel() {
    document.querySelectorAll("[data-today]").forEach((el) => {
      el.textContent = `${U.weekday(new Date())} ${U.formatDate(new Date())}`;
    });
  }

  function renderTestimonials() {
    const mount = document.getElementById("testimonialGrid");
    if (!mount) return;
    mount.innerHTML = TESTIMONIALS.map((t) => `
      <article class="testimonial">
        <i data-lucide="quote" class="quote-ic"></i>
        <div class="stars-row">${icon("star")}${icon("star")}${icon("star")}${icon("star")}${icon("star")}</div>
        <p>« ${U.esc(t.text)} »</p>
        <div class="testimonial-author">
          <span class="avatar avatar--sm">${U.esc(t.initials)}</span>
          <div><b>${U.esc(t.name)}</b><small>${U.esc(t.role)}</small></div>
        </div>
        <span class="testimonial-fictional">${icon("info")} Témoignage fictif de démonstration</span>
      </article>`).join("");
    PC.icons();
  }

  function renderSteps() {
    const mount = document.getElementById("stepsGrid");
    if (!mount) return;
    mount.innerHTML = STEPS.map((s, i) => `
      <article class="step-card">
        <span class="step-num">0${i + 1}</span>
        <div class="step-icon ${s.tone}">${icon(s.icon)}</div>
        <h3>${s.title}</h3>
        <p>${s.text}</p>
      </article>`).join("");
    PC.icons();
  }

  function renderFeatures() {
    const mount = document.getElementById("featureList");
    if (!mount) return;
    mount.innerHTML = FEATURES.map((f) => `
      <div class="feature-item">
        <span class="f-icon">${icon(f.icon)}</span>
        <div><h4>${f.title}</h4><p>${f.text}</p></div>
      </div>`).join("");
    PC.icons();
  }

  function init() {
    PC.layout.init("accueil");
    PC.doctorsDirectory.fillDistricts("districtFilter");
    PC.doctorsDirectory.fillSpecialties("specialtyFilter");
    PC.doctorsDirectory.grid({
      gridId: "doctorGrid",
      countId: "doctorCount",
      searchId: "doctorSearch",
      districtId: "districtFilter",
      specialtyId: "specialtyFilter",
      pageSize: 6
    });
    renderSteps();
    renderFeatures();
    renderTestimonials();
    recentActivity();
    contactForm();
    animatedStats();
    mobileFindButtons();
    liveDateLabel();
    const findBtn = document.getElementById("findDoctorBtn");
    if (findBtn) findBtn.addEventListener("click", (e) => {
      const grid = document.getElementById("doctorGrid");
      if (grid) { e.preventDefault(); document.getElementById("doctors").scrollIntoView({ behavior: "smooth", block: "start" }); }
    });
    const year = document.getElementById("year");
    if (year) year.textContent = new Date().getFullYear();
    PC.icons();
  }

  return { init };
})();
