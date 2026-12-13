/* ==========================================================================
   PediCare — layout.js
   En-tête (navbar + menu mobile), pied de page et liens d'authentification
   partagés par les pages publiques.
   ========================================================================== */
PC.layout = (() => {
  const U = PC.util;
  const icon = PC.icon;

  const brand = (tagline = "La santé des enfants à Tiaret") => `
    <a class="brand" href="index.html" aria-label="PediCare, retour à l'accueil">
      <span class="brand-mark">${icon("heart-pulse")}</span>
      <span class="brand-text">
        <span class="brand-name">Pedi<span>Care</span></span>
        <span class="brand-tag">${U.esc(tagline)}</span>
      </span>
    </a>`;

  const authActions = () => {
    const user = PC.auth.current();
    if (user) {
      return `
        <div class="nav-user">
          ${PC.ui.avatar(user, "avatar--sm", user.photo)}
          <div>
            <div class="nav-user-name">${U.esc(user.firstName)}</div>
            <div class="nav-user-role">${U.esc(PC.config.roleLabels[user.role] || user.role)}</div>
          </div>
        </div>
        <a class="btn btn-primary btn-sm" href="${dashboardFor(user.role)}">${icon("layout-dashboard")} Mon espace</a>`;
    }
    return `
      <a class="btn btn-outline btn-sm" href="login.html">${icon("log-in")} Connexion</a>
      <a class="btn btn-primary btn-sm" href="register.html">${icon("user-plus")} Créer un compte</a>`;
  };

  const dashboardFor = (role) => ({
    parent: "dashboard-parent.html",
    pediatre: "dashboard-pediatre.html",
    secretaire: "dashboard-secretaire.html",
    admin: "dashboard-admin.html"
  }[role] || "login.html");

  const NAV = [
    { href: "index.html", label: "Accueil", key: "accueil" },
    { href: "doctors.html", label: "Nos pédiatres", key: "pédiatres" },
    { href: "index.html#how", label: "Comment ça marche", key: "fonctionnement" },
    { href: "index.html#about", label: "À propos", key: "à-propos" },
    { href: "index.html#contact", label: "Contact", key: "contact" }
  ];

  function renderHeader(active = "accueil") {
    const links = NAV.map((n) => `<a href="${n.href}" class="${n.key === active ? "is-active" : ""}">${n.label}</a>`).join("");
    const mobileLinks = NAV.map((n) => `<a class="mnav-link" href="${n.href}">${icon(n.key === "accueil" ? "home" : n.key === "pédiatres" ? "stethoscope" : n.key === "fonctionnement" ? "list-checks" : n.key === "à-propos" ? "info" : "mail")}${n.label}</a>`).join("");
    const html = `
      <header class="site-header" id="siteHeader">
        <div class="container nav">
          ${brand()}
          <nav class="nav-links" aria-label="Navigation principale">${links}</nav>
          <div class="nav-actions">
            ${authActions()}
            <button class="nav-burger" id="burger" aria-label="Ouvrir le menu" aria-expanded="false">${icon("menu")}</button>
          </div>
        </div>
      </header>
      <div class="mobile-nav" id="mobileNav" aria-hidden="true">
        <div class="mobile-nav-panel">
          <div class="mobile-nav-head">
            ${brand("Tiaret, Algérie")}
            <button class="icon-btn" id="mobileNavClose" aria-label="Fermer le menu">${icon("x")}</button>
          </div>
          <button class="btn btn-primary btn-block mt-16" data-open="login">${icon("stethoscope")} Trouver un pédiatre</button>
          <div class="mobile-nav-sep"></div>
          ${mobileLinks}
          <div class="mobile-nav-sep"></div>
          <div class="mobile-nav-cta">
            ${authActions()}
          </div>
        </div>
      </div>`;
    const mount = document.getElementById("layout-header");
    if (mount) mount.innerHTML = html;
    bindHeader();
  }

  function bindHeader() {
    const burger = document.getElementById("burger");
    const drawer = document.getElementById("mobileNav");
    const close = document.getElementById("mobileNavClose");
    if (!burger || !drawer) return;
    const setOpen = (open) => {
      drawer.classList.toggle("is-open", open);
      drawer.setAttribute("aria-hidden", String(!open));
      burger.setAttribute("aria-expanded", String(open));
      document.body.style.overflow = open ? "hidden" : "";
    };
    burger.addEventListener("click", () => setOpen(true));
    close && close.addEventListener("click", () => setOpen(false));
    drawer.addEventListener("click", (e) => { if (e.target === drawer) setOpen(false); });
    drawer.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setOpen(false)));
  }

  function footer() {
    const year = new Date().getFullYear();
    return `
      <footer class="site-footer">
        <div class="container">
          <div class="footer-grid">
            <div class="footer-about">
              ${brand("La santé des enfants à Tiaret")}
              <p>PediCare centralise la prise de rendez-vous entre les parents, les pédiatres et les secrétariats médicaux de la wilaya de Tiaret. Un projet universitaire de démonstration, conçu comme une véritable plateforme.</p>
              <div class="footer-badges">
                <span>${icon("shield-check")} Base PostgreSQL sécurisée</span>
                <span>${icon("server")} API Node.js authentifiée</span>
                <span>${icon("map-pin")} Tiaret, DZ</span>
              </div>
            </div>
            <div class="footer-col">
              <h5>Plateforme</h5>
              <ul>
                <li><a href="doctors.html">Nos pédiatres</a></li>
                <li><a href="index.html#how">Comment ça marche</a></li>
                <li><a href="index.html#features">Nos engagements</a></li>
                <li><a href="register.html">Créer un compte parent</a></li>
                <li><a href="register.html?role=pediatre">Espace pédiatre</a></li>
              </ul>
            </div>
            <div class="footer-col">
              <h5>Espaces</h5>
              <ul>
                <li><a href="login.html">Connexion</a></li>
                <li><a href="dashboard-parent.html">Espace parent</a></li>
                <li><a href="dashboard-pediatre.html">Espace pédiatre</a></li>
                <li><a href="dashboard-secretaire.html">Espace secrétaire</a></li>
                <li><a href="dashboard-admin.html">Espace administrateur</a></li>
              </ul>
            </div>
            <div class="footer-col">
              <h5>Contact</h5>
              <ul>
                <li>${icon("map-pin")} ${U.esc(PC.config.address)}</li>
                <li>${icon("phone")} <a href="tel:${PC.config.phone.replace(/\s/g, "")}">${PC.config.phone}</a></li>
                <li>${icon("mail")} <a href="mailto:${PC.config.email}">${PC.config.email}</a></li>
                <li>${icon("clock")} Dim – Jeu · 08:00 – 17:00</li>
              </ul>
            </div>
          </div>
          <div class="footer-bottom">
            <p>${icon("graduation-cap")} Projet universitaire ${year} — Tiaret, Algérie · Données fictives de démonstration</p>
            <div class="footer-links">
              <a href="index.html#about">À propos</a>
              <a href="index.html#contact">Contact</a>
              <a href="login.html">Connexion</a>
            </div>
          </div>
        </div>
      </footer>`;
  }

  function renderFooter() {
    const mount = document.getElementById("layout-footer");
    if (mount) mount.innerHTML = footer();
  }

  function init(active) {
    renderHeader(active);
    renderFooter();
    PC.icons();
    const header = document.getElementById("siteHeader");
    if (header) {
      const onScroll = () => header.classList.toggle("is-scrolled", window.scrollY > 8);
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }
  }

  /* Modale "trouver un pédiatre" rapide utilisée par les CTA */
  function findDoctorModal() {
    const doctors = PC.pediatricians.publicList();
    PC.ui.open({
      title: "Choisissez votre pédiatre",
      subtitle: "Sélectionnez un pédiatre de démonstration pour ouvrir sa fiche et réserver un créneau.",
      size: "lg",
      body: `<div class="choice-grid">${doctors.map((d) => `
        <a class="choice-card" href="doctor.html?id=${encodeURIComponent(d.id)}">
          ${PC.ui.avatar(d, "avatar", d.photo)}
          <span>
            <b>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b>
            <small>${U.esc(d.specialty)} · ${U.esc(d.district)}</small>
          </span>
        </a>`).join("")}</div>`,
      foot: `<a class="btn btn-outline" href="doctors.html">Voir tous les pédiatres</a>`
    });
  }

  return { init, renderHeader, renderFooter, findDoctorModal, dashboardFor, brand };
})();
