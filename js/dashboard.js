/* ==========================================================================
   PediCare — dashboard.js
   Coquille commune des tableaux de bord : sidebar, barre supérieure,
   routeur par vues (hash), notifications, déconnexion, pied de page.
   ========================================================================== */
PC.shell = (() => {
  const U = PC.util;
  const icon = PC.icon;
  let current = null;
  let views = {};
  let defaults = "";
  let onChange = null;
  let currentViewId = "";

  function notificationsPanel(user) {
    const list = PC.Notifications.forUser(user.id);
    PC.ui.open({
      title: "Notifications",
      subtitle: `${PC.Notifications.unread(user.id)} non lue(s) · notifications internes de démonstration`,
      size: "md",
      body: list.length ? `<div class="notif-list" style="margin:-24px -26px">
        ${list.map((n) => `
          <div class="notif-item ${n.read ? "" : "is-unread"}">
            <span class="notif-ic ${n.type === "appointment" ? "teal" : n.type === "warning" ? "amber" : n.type === "success" ? "" : "violet"}">${icon(n.type === "appointment" ? "calendar-check" : n.type === "warning" ? "triangle-alert" : n.type === "success" ? "circle-check-big" : "info")}</span>
            <div class="notif-body">
              <b>${U.esc(n.title)}</b>
              <p>${U.esc(n.message)}</p>
              <small>${U.relative(n.createdAt)}</small>
            </div>
            ${n.read ? "" : `<span class="notif-unread-dot"></span>`}
          </div>`).join("")}
      </div>` : PC.ui.emptyState({ icon: "bell-off", title: "Aucune notification", text: "Les alertes de rendez-vous, rappels et validations apparaîtront ici." }),
      foot: `<button class="btn btn-outline" id="markAllRead">${icon("check-check")} Tout marquer comme lu</button>
             <button class="btn btn-primary" data-modal-close>Fermer</button>`,
      onMount: (dialog) => {
        const btn = dialog.querySelector("#markAllRead");
        if (btn) btn.addEventListener("click", () => {
          PC.Notifications.markAllRead(user.id);
          dialog.__api.close();
          refreshShell();
          PC.ui.toast("Toutes les notifications sont marquées comme lues.", "success");
        });
      }
    });
  }

  function renderSidebar(user, nav) {
    const unread = PC.Notifications.unread(user.id);
    const scopeClass = { parent: "", pediatre: "sidebar-scope--teal", secretaire: "sidebar-scope--amber", admin: "sidebar-scope--violet" }[user.role] || "";
    return `
      <aside class="sidebar" id="appSidebar">
        <div class="sidebar-brand">
          ${PC.layout.brand("Tiaret, Algérie")}
        </div>
        <div class="sidebar-scope ${scopeClass}">${icon(PC.config.roleLabels[user.role] === "Parent d'enfant" ? "baby" : user.role === "pediatre" ? "stethoscope" : user.role === "secretaire" ? "clipboard-list" : "shield-check")} ${U.esc(PC.config.roleSpaces[user.role] || "Espace")}</div>
        <nav class="sidebar-nav" aria-label="Navigation du tableau de bord">
          <div class="sidebar-section-label">Navigation</div>
          ${nav.map((item) => `
            <button class="sidebar-link ${item.id === defaults ? "is-active" : ""}" data-view="${item.id}">
              ${icon(item.icon)} <span>${U.esc(item.label)}</span>
              ${item.badge ? `<span class="sl-badge ${item.badgeClass || ""}" data-badge="${item.id}">${item.badge}</span>` : ""}
            </button>`).join("")}
        </nav>
        <div class="sidebar-foot">
          ${nav.some((item) => item.id === "notifications") ? "" : `<button class="sidebar-link" data-notifications>${icon("bell")} <span>Notifications</span>${unread ? `<span class="sl-badge sl-badge--danger">${unread}</span>` : ""}</button>`}
          <button class="sidebar-link" data-logout>${icon("log-out")} <span>Déconnexion</span></button>
          <button class="sidebar-user" data-profile>
            ${PC.ui.avatar(user, "avatar--sm", user.photo)}
            <span>
              <b>${U.esc(user.firstName)} ${U.esc(user.lastName)}</b>
              <small>${U.esc(PC.config.roleLabels[user.role])}</small>
            </span>
            ${icon("chevron-right")}
          </button>
        </div>
      </aside>
      <div class="drawer-overlay" id="drawerOverlay"></div>`;
  }

  function renderTopbar(user, title, subtitle) {
    const unread = PC.Notifications.unread(user.id);
    return `
      <header class="topbar-dash">
        <div class="topbar-dash-left">
          <button class="dash-burger" id="dashBurger" aria-label="Ouvrir la navigation">${icon("menu")}</button>
          <div class="topbar-title">
            <h1 id="viewTitle">${U.esc(title)}</h1>
            <p id="viewSubtitle">${U.esc(subtitle)}</p>
          </div>
        </div>
        <div class="topbar-dash-right">
          <div class="dash-search">
            ${icon("search")}
            <input type="search" id="globalSearch" placeholder="Rechercher…" aria-label="Recherche globale">
          </div>
          <button class="icon-btn" data-notifications aria-label="Notifications">
            ${icon("bell")}${unread ? '<span class="dot"></span>' : ""}
          </button>
          <div class="topbar-user">
            ${PC.ui.avatar(user, "avatar", user.photo)}
            <div>
              <b>${U.esc(user.firstName)} ${U.esc(user.lastName)}</b>
              <small>${U.esc(PC.config.roleLabels[user.role])}</small>
            </div>
          </div>
        </div>
      </header>`;
  }

  function refreshView(viewId) {
    const meta = views[viewId];
    const el = document.getElementById(`view-${viewId}`);
    if (!meta || !el) return;
    if (typeof meta.render === "function") el.innerHTML = meta.render();
    if (typeof meta.mount === "function") meta.mount();
    PC.icons();
  }

  function route(viewId) {
    if (!views[viewId]) viewId = defaults;
    currentViewId = viewId;
    PC.util.$$(".view").forEach((v) => v.classList.toggle("is-active", v.id === `view-${viewId}`));
    PC.util.$$(".sidebar-link[data-view]").forEach((btn) => btn.classList.toggle("is-active", btn.getAttribute("data-view") === viewId));
    const meta = views[viewId];
    const title = document.getElementById("viewTitle");
    const subtitle = document.getElementById("viewSubtitle");
    if (title) title.textContent = meta.title;
    if (subtitle) subtitle.textContent = meta.subtitle;
    document.title = `${meta.title} — PediCare`;
    /* Re-rendu systématique : les données locales ont pu changer (réservation, annulation, ajout d'enfant…). */
    refreshView(viewId);
    closeDrawer();
    window.scrollTo({ top: 0, behavior: "smooth" });
    if (typeof onChange === "function") onChange(viewId, current);
  }

  function goTo(viewId) {
    const hash = `#/${viewId}`;
    if (window.location.hash === hash) route(viewId);
    else window.location.hash = hash;
  }

  function openDrawer() {
    const sidebar = document.getElementById("appSidebar");
    const overlay = document.getElementById("drawerOverlay");
    if (sidebar) sidebar.classList.add("is-open");
    if (overlay) overlay.classList.add("is-open");
    document.body.style.overflow = "hidden";
  }
  function closeDrawer() {
    const sidebar = document.getElementById("appSidebar");
    const overlay = document.getElementById("drawerOverlay");
    if (sidebar) sidebar.classList.remove("is-open");
    if (overlay) overlay.classList.remove("is-open");
    document.body.style.overflow = "";
  }

  function refreshShell() {
    if (!current) return;
    const unread = PC.Notifications.unread(current.id);
    const badge = document.querySelector('.sidebar-link[data-notifications] .sl-badge');
    if (badge) badge.remove();
    if (unread) {
      const btn = document.querySelector(".sidebar-link[data-notifications]");
      if (btn) btn.insertAdjacentHTML("beforeend", `<span class="sl-badge sl-badge--danger">${unread}</span>`);
    }
    const bell = document.querySelector('.icon-btn[data-notifications]');
    if (bell) bell.innerHTML = `${icon("bell")}${unread ? '<span class="dot"></span>' : ""}`;
    PC.icons();
  }

  function mount({ user, nav, views: viewMap, defaultView, onChange: cb }) {
    current = user;
    views = viewMap;
    defaults = defaultView;
    onChange = cb || null;
    const first = views[defaultView];
    const root = document.getElementById("appRoot");
    root.innerHTML = `
      <div class="app-shell">
        ${renderSidebar(user, nav)}
        <div class="app-main">
          ${renderTopbar(user, first.title, first.subtitle)}
          <div class="app-content">${Object.entries(views).map(([id, v]) => `<section class="view" id="view-${id}">${v.render()}</section>`).join("")}</div>
        </div>
      </div>`;
    PC.icons();

    /* Navigation */
    document.querySelectorAll(".sidebar-link[data-view]").forEach((btn) => {
      btn.addEventListener("click", () => goTo(btn.getAttribute("data-view")));
    });
    document.querySelectorAll("[data-notifications]").forEach((btn) => {
      btn.addEventListener("click", () => notificationsPanel(current));
    });
    document.querySelectorAll("[data-logout]").forEach((btn) => {
      btn.addEventListener("click", () => PC.authUI.logout());
    });
    document.querySelectorAll("[data-profile]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (views.profil) goTo("profil");
        else if (views.profile) goTo("profile");
        else if (views.settings) goTo("settings");
        else if (views.parametres) goTo("parametres");
      });
    });
    const globalSearch = document.getElementById("globalSearch");
    if (globalSearch) {
      globalSearch.addEventListener("input", PC.util.debounce(() => {
        const q = globalSearch.value.trim();
        if (q.length < 2) return;
        openSearchResults(q, user);
        globalSearch.value = "";
      }, 320));
    }
    const burger = document.getElementById("dashBurger");
    if (burger) burger.addEventListener("click", openDrawer);
    const overlay = document.getElementById("drawerOverlay");
    if (overlay) overlay.addEventListener("click", closeDrawer);

    const initial = (U.hashParts()[0] || defaultView);
    route(initial);
    window.addEventListener("hashchange", () => route(U.hashParts()[0] || defaultView));
    PC.db.bus.on("change", () => refreshShell());
    return { goTo, route, refreshShell, get currentView() { return currentViewId; } };
  }

  /* Recherche globale : médecins, patients, rendez-vous accessibles au rôle courant */
  function openSearchResults(query, user) {
    const U = PC.util;
    const nq = U.normalize(query);
    const doctors = PC.pediatricians.publicList().filter((d) => U.normalize(`dr ${d.firstName} ${d.lastName} ${d.specialty} ${d.district}`).includes(nq));
    let appts = [];
    let kids = [];
    if (user.role === "parent") {
      appts = PC.appointments.forParent(user.id).filter((a) => U.normalize(`${a.childName} ${a.docteurName} ${a.code} ${a.motif}`).includes(nq));
      kids = PC.Children.forParent(user.id).filter((c) => U.normalize(`${c.firstName} ${c.lastName}`).includes(nq));
    } else if (user.role === "pediatre") {
      appts = PC.appointments.forDoctor(user.id).filter((a) => U.normalize(`${a.childName} ${a.parentName} ${a.code}`).includes(nq));
    } else if (user.role === "secretaire") {
      appts = PC.appointments.forSecretary(user.id).filter((a) => U.normalize(`${a.childName} ${a.parentName} ${a.code} ${a.phone || ""}`).includes(nq));
    } else if (user.role === "admin") {
      appts = PC.appointments.all().filter((a) => U.normalize(`${a.childName} ${a.parentName} ${a.code} ${a.docteurName}`).includes(nq)).slice(0, 6);
    }
    const hasResults = doctors.length || appts.length || kids.length;
    PC.ui.open({
      size: "md",
      title: `Résultats pour « ${U.esc(query)} »`,
      subtitle: hasResults ? `${doctors.length + appts.length + kids.length} résultat(s)` : "Aucun résultat",
      body: hasResults ? `
        ${kids.length ? `<div class="panel-head" style="padding:0 0 10px"><h3>${PC.icon("baby")} Enfants</h3></div>
          <div style="display:grid;gap:8px;margin-bottom:18px">${kids.map((c) => `<div style="display:flex;gap:10px;align-items:center;padding:9px;border:1px solid var(--line);border-radius:10px">${PC.ui.avatar({ firstName: c.firstName, lastName: c.lastName }, "avatar--sm")}<div><b style="font-size:12.5px">${U.esc(c.firstName)} ${U.esc(c.lastName)}</b><small style="display:block;color:var(--muted);font-size:11px">${U.ageFromBirth(c.birthDate)}</small></div></div>`).join("")}</div>` : ""}
        ${appts.length ? `<div class="panel-head" style="padding:0 0 10px"><h3>${PC.icon("calendar-days")} Rendez-vous</h3></div>
          <div style="display:grid;gap:8px;margin-bottom:18px">${appts.slice(0, 6).map((a) => `<button class="choice-card" data-search-appt="${a.id}" style="width:100%"><div style="text-align:left"><b>${U.esc(a.childName)} · ${U.formatDate(a.date)} ${a.heure}</b><small>${U.esc(a.docteurName)} · ${U.esc(a.code)}</small></div></button>`).join("")}</div>` : ""}
        ${doctors.length ? `<div class="panel-head" style="padding:0 0 10px"><h3>${PC.icon("stethoscope")} Pédiatres</h3></div>
          <div style="display:grid;gap:8px">${doctors.map((d) => `<a class="choice-card" href="doctor.html?id=${encodeURIComponent(d.id)}">${PC.ui.avatar(d, "avatar", d.photo)}<span><b>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b><small>${U.esc(d.specialty)} · ${U.esc(d.district)}</small></span></a>`).join("")}</div>` : ""}`
        : PC.ui.emptyState({ icon: "search-x", title: "Aucun résultat", text: "Essayez un nom de patient, un code de rendez-vous ou un nom de pédiatre." }),
      foot: `<button class="btn btn-primary" data-modal-close>Fermer</button>`,
      onMount: (dialog) => {
        dialog.querySelectorAll("[data-search-appt]").forEach((btn) => {
          btn.addEventListener("click", () => {
            dialog.__api.close();
            if (user.role === "parent") {
              goTo("appointments");
              setTimeout(() => {
                const card = document.querySelector(`[data-appt-detail="${btn.getAttribute("data-search-appt")}"]`);
                if (card) card.click();
              }, 220);
            }
          });
        });
      }
    });
    PC.icons();
  }

  /* Vérifie la session et redirige si nécessaire */
  function requireRole(role) {
    const user = PC.auth.current();
    if (!user) {
      const target = `${window.location.pathname.split("/").pop() || "index.html"}${window.location.search}`;
      window.location.href = `login.html?next=${encodeURIComponent(target)}`;
      return null;
    }
    if (user.role !== role) {
      const target = PC.authUI.ROLE_HOME[user.role] || "index.html";
      PC.ui.toast(`Cet espace est réservé aux comptes « ${PC.config.roleLabels[role]} ».`, "warn", "Accès restreint");
      setTimeout(() => { window.location.href = target; }, 900);
      return null;
    }
    return user;
  }

  return { mount, requireRole, route, refreshView, goTo, refreshShell, openDrawer, closeDrawer };
})();
