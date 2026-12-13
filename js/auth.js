/* ==========================================================================
   PediCare — auth.js
   Connexion, inscription (parent / pédiatre / secrétaire) et vérification de
   contact. Formulaires réels, validation côté navigateur, données locales.
   ========================================================================== */
PC.authUI = (() => {
  const U = PC.util;
  const icon = PC.icon;

  const ROLE_HOME = {
    parent: "dashboard-parent.html",
    pediatre: "dashboard-pediatre.html",
    secretaire: "dashboard-secretaire.html",
    admin: "dashboard-admin.html"
  };

  const DEMO_ACCOUNTS = [
    { role: "parent", email: "parent@pedicare.dz", label: "Parent", name: "Amina Bouzidi" },
    { role: "pediatre", email: "amine.benali@pedicare.dz", label: "Pédiatre", name: "Dr Amine Benali" },
    { role: "secretaire", email: "secretaire@pedicare.dz", label: "Secrétaire", name: "Leila Hamdi" },
    { role: "admin", email: "admin@pedicare.dz", label: "Administrateur", name: "Lynda Ferhat" }
  ];

  function redirectAfterLogin(user) {
    const params = new URLSearchParams(window.location.search);
    const next = params.get("next");
    if (next && /^[\w.-]+\.html(\?.*)?$/.test(next) && !/login|register/.test(next)) {
      window.location.href = next;
      return;
    }
    window.location.href = ROLE_HOME[user.role] || "index.html";
  }

  /* --------------------------- Connexion --------------------------- */
  function renderLogin() {
    const root = document.getElementById("authRoot");
    if (!root) return;
    const existing = PC.auth.current();
    const roleTabs = ["", "parent", "pediatre", "secretaire", "admin"];
    root.innerHTML = `
      <div class="auth-layout">
        <aside class="auth-aside">
          <div>
            ${PC.layout.brand("La santé des enfants à Tiaret")}
            <h2>Retrouvez votre espace <em>PediCare</em></h2>
            <p class="auth-aside-sub">Un seul point d'entrée pour gérer vos rendez-vous, votre planning et le suivi de vos patients à Tiaret.</p>
            <div class="auth-benefits">
              <div class="auth-benefit"><span class="ab-ic">${icon("calendar-check")}</span><div><b>Vos rendez-vous centralisés</b><small>Consultez, téléchargez et annulez vos rendez-vous en quelques clics.</small></div></div>
              <div class="auth-benefit"><span class="ab-ic">${icon("users-round")}</span><div><b>Quatre espaces dédiés</b><small>Parent, pédiatre, secrétaire ou administrateur : chacun retrouve son tableau de bord.</small></div></div>
              <div class="auth-benefit"><span class="ab-ic">${icon("key-round")}</span><div><b>Codes de vérification</b><small>Chaque rendez-vous possède un code unique pour le contrôle au cabinet.</small></div></div>
            </div>
          </div>
          <div class="auth-aside-foot">${icon("shield-check")} Démonstration frontend · données stockées dans votre navigateur</div>
        </aside>
        <div class="auth-main">
          <div class="auth-main-top">
            <a class="btn btn-ghost btn-sm" href="index.html">${icon("arrow-left")} Retour à l'accueil</a>
            <span class="pill-demo">${icon("flask-conical")} Comptes de démonstration</span>
          </div>
          <div class="auth-main-body">
            <div class="auth-card">
              ${existing ? `<div class="form-alert form-alert--info show">${icon("info")}<span>Vous êtes déjà connecté en tant que <b>${U.esc(existing.fullName)}</b>. <a href="${ROLE_HOME[existing.role]}" class="text-blue">Accéder à mon espace</a></span></div>` : ""}
              <h1 class="auth-title">Connexion à votre espace</h1>
              <p class="auth-sub">Sélectionnez votre profil puis saisissez vos identifiants de démonstration.</p>
              <form id="loginForm" class="auth-form" novalidate>
                <div class="auth-role-tabs" role="tablist" aria-label="Type de compte">
                  ${roleTabs.map((r) => `<button type="button" class="auth-role-tab ${r === "" ? "active" : ""}" data-role="${r}">${r === "" ? "Tous" : PC.config.roleLabels[r].split(" ")[0]}</button>`).join("")}
                </div>
                <div class="field" data-field="email">
                  <label for="loginEmail">Adresse e-mail <span class="req">*</span></label>
                  <div class="input-wrap">${icon("mail")}<input id="loginEmail" name="email" type="email" placeholder="vous@exemple.dz" autocomplete="username"></div>
                  <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                </div>
                <div class="field" data-field="password">
                  <label for="loginPassword">Mot de passe <span class="req">*</span></label>
                  <div class="input-wrap has-toggle">${icon("lock")}
                    <input id="loginPassword" name="password" type="password" placeholder="Votre mot de passe" autocomplete="current-password" data-pw>
                    <button type="button" class="pw-toggle" data-pw-toggle aria-label="Afficher le mot de passe">${icon("eye")}</button>
                  </div>
                  <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                </div>
                <div class="flex items-center justify-between" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
                  <label class="checkbox-row"><input type="checkbox" name="remember" checked> Se souvenir de moi</label>
                  <button type="button" class="btn-link" id="forgotLink">Mot de passe oublié ?</button>
                </div>
                <button class="btn btn-primary btn-lg btn-block" type="submit" id="loginSubmit">${icon("log-in")} Se connecter</button>
              </form>
              <div class="auth-divider">ou utilisez un compte de démonstration</div>
              <div class="demo-accounts">
                <div class="demo-accounts-head">
                  <b>${icon("key-round")} Accès rapide</b>
                  <span class="field-hint">Mot de passe : <b>${PC.config.demoPassword}</b></span>
                </div>
                <div class="demo-acc-grid">
                  ${DEMO_ACCOUNTS.map((a) => `
                    <button type="button" class="demo-acc" data-demo-email="${a.email}" data-demo-role="${a.role}">
                      <b>${a.label}</b>
                      <small>${a.email}</small>
                    </button>`).join("")}
                </div>
              </div>
              <p class="auth-switch">Pas encore de compte ? <a href="register.html">Créer un compte</a></p>
              <p class="auth-footnote">Démonstration pédagogique : l'authentification est simulée côté navigateur et ne constitue pas une sécurité de production.</p>
            </div>
          </div>
        </div>
      </div>`;
    PC.icons();

    let selectedRole = "";
    root.querySelectorAll("[data-role]").forEach((tab) => {
      tab.addEventListener("click", () => {
        root.querySelectorAll("[data-role]").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        selectedRole = tab.getAttribute("data-role");
      });
    });

    root.querySelectorAll("[data-demo-email]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const email = btn.getAttribute("data-demo-email");
        document.getElementById("loginEmail").value = email;
        document.getElementById("loginPassword").value = PC.config.demoPassword;
        selectedRole = btn.getAttribute("data-demo-role");
        root.querySelectorAll("[data-role]").forEach((t) => t.classList.toggle("active", t.getAttribute("data-role") === selectedRole));
        PC.ui.toast("Identifiants de démonstration préremplis. Cliquez sur « Se connecter ».", "info");
      });
    });

    const forgot = document.getElementById("forgotLink");
    if (forgot) forgot.addEventListener("click", () => {
      PC.ui.open({
        size: "sm",
        title: "Mot de passe oublié",
        body: `<div class="notice-bar">${icon("info")}<span>Cette plateforme est une <strong>démonstration frontend</strong> : aucun e-mail de réinitialisation n'est envoyé.</span></div>
          <p class="mt-16" style="font-size:13px;color:var(--muted);line-height:1.7">Utilisez le mot de passe de démonstration <b>${PC.config.demoPassword}</b> pour tous les comptes, ou créez un nouveau compte depuis la page d'inscription.</p>`,
        foot: `<a class="btn btn-primary" href="register.html">Créer un compte</a>`
      });
    });

    const form = document.getElementById("loginForm");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const result = PC.ui.validate(form, [
        { name: "email", required: true, checks: [PC.ui.rules.email] },
        { name: "password", required: true }
      ]);
      if (!result.ok) return;
      const btn = document.getElementById("loginSubmit");
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Connexion…`;
      setTimeout(() => {
        const response = PC.auth.login(result.values.email, result.values.password, selectedRole || null);
        if (!response.ok) {
          btn.disabled = false;
          btn.innerHTML = `${icon("log-in")} Se connecter`;
          PC.icons();
          PC.ui.alertBox(form, response.error, "error");
          PC.ui.setError(form.elements.password, response.error);
          PC.ui.toast(response.error, "error", "Connexion impossible");
          return;
        }
        PC.ui.toast(`Bienvenue ${response.user.firstName} ! Redirection vers votre espace.`, "success", "Connexion réussie");
        setTimeout(() => redirectAfterLogin(response.user), 550);
      }, 420);
    });
  }

  /* --------------------------- Inscription --------------------------- */
  function renderRegister() {
    const root = document.getElementById("authRoot");
    if (!root) return;
    const params = new URLSearchParams(window.location.search);
    let role = params.get("role") || "parent";
    if (!["parent", "pediatre", "secretaire"].includes(role)) role = "parent";
    const preselectedDoctor = params.get("doctor") || "";
    const doctors = PC.pediatricians.publicList();

    const roleMeta = {
      parent: { title: "Créer un compte parent", sub: "Gérez les rendez-vous de vos enfants et téléchargez vos confirmations.", icon: "baby", tone: "" },
      pediatre: { title: "Créer un compte pédiatre", sub: "Publiez vos disponibilités et recevez les rendez-vous de vos patients.", icon: "stethoscope", tone: "teal" },
      secretaire: { title: "Créer un compte secrétaire", sub: "Rejoignez le cabinet d'un pédiatre et gérez son planning au quotidien.", icon: "clipboard-list", tone: "violet" }
    };

    const preselected = doctors.find((d) => d.id === preselectedDoctor);
    const doctorOptions = [`<option value="">— Sélectionner le pédiatre associé —</option>`]
      .concat(doctors.map((d) => `<option value="${d.id}" ${d.id === preselectedDoctor ? "selected" : ""}>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)} — ${U.esc(d.clinic)}</option>`))
      .join("");

    root.innerHTML = `
      <div class="auth-layout">
        <aside class="auth-aside">
          <div>
            ${PC.layout.brand("La santé des enfants à Tiaret")}
            <h2>Rejoignez <em>PediCare</em></h2>
            <p class="auth-aside-sub">Un compte adapté à votre rôle, des données conservées localement et un parcours de démonstration complet.</p>
            <div class="auth-benefits">
              <div class="auth-benefit"><span class="ab-ic">${icon("user-round")}</span><div><b>Parent</b><small>Ajoutez vos enfants, réservez des créneaux et suivez vos rendez-vous.</small></div></div>
              <div class="auth-benefit"><span class="ab-ic">${icon("stethoscope")}</span><div><b>Pédiatre</b><small>Profile validé par l'administrateur, planning et évaluations.</small></div></div>
              <div class="auth-benefit"><span class="ab-ic">${icon("clipboard-list")}</span><div><b>Secrétaire</b><small>Planning du cabinet, vérification des codes et rappels.</small></div></div>
            </div>
          </div>
          <div class="auth-aside-foot">${icon("shield-check")} Inscription de démonstration · aucun backend requis</div>
        </aside>
        <div class="auth-main">
          <div class="auth-main-top">
            <a class="btn btn-ghost btn-sm" href="index.html">${icon("arrow-left")} Retour à l'accueil</a>
            <a class="btn btn-ghost btn-sm" href="login.html">Déjà un compte ? ${icon("log-in")}</a>
          </div>
          <div class="auth-main-body">
            <div class="auth-card">
              <h1 class="auth-title" id="regTitle">${roleMeta[role].title}</h1>
              <p class="auth-sub" id="regSub">${roleMeta[role].sub}</p>
              <div class="auth-role-tabs mt-24" role="tablist" aria-label="Type de compte" style="grid-template-columns:repeat(3,1fr)">
                <button type="button" class="auth-role-tab ${role === "parent" ? "active" : ""}" data-role="parent">Parent</button>
                <button type="button" class="auth-role-tab ${role === "pediatre" ? "active" : ""}" data-role="pediatre">Pédiatre</button>
                <button type="button" class="auth-role-tab ${role === "secretaire" ? "active" : ""}" data-role="secretaire">Secrétaire</button>
              </div>
              ${preselected ? `<div class="form-alert form-alert--info show mt-16">${icon("stethoscope")}<span>Inscription associée au cabinet du <b>Dr ${U.esc(preselected.firstName)} ${U.esc(preselected.lastName)}</b> — ${U.esc(preselected.clinic)}.</span></div>` : ""}
              <form id="registerForm" class="auth-form" novalidate>
                <div class="form-grid">
                  <div class="field"><label for="regLastName">Nom <span class="req">*</span></label><input id="regLastName" name="lastName" placeholder="Votre nom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="regFirstName">Prénom <span class="req">*</span></label><input id="regFirstName" name="firstName" placeholder="Votre prénom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field field--full"><label for="regEmail">Adresse e-mail <span class="req">*</span></label>
                    <div class="input-wrap">${icon("mail")}<input id="regEmail" name="email" type="email" placeholder="vous@exemple.dz" autocomplete="email"></div>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>
                  <div class="field"><label for="regPhone">Téléphone <span class="req">*</span></label>
                    <div class="input-wrap">${icon("phone")}<input id="regPhone" name="phone" type="tel" placeholder="0550 12 34 56"></div>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>
                  <div class="field"><label for="regCity">Ville</label>
                    <div class="input-wrap">${icon("map-pin")}<input id="regCity" name="city" value="Tiaret" readonly></div>
                  </div>

                  <div class="field field--full" data-role-field="secretaire" ${role === "secretaire" ? "" : "hidden"}>
                    <label for="regDoctor">Pédiatre associé <span class="req">*</span></label>
                    <select id="regDoctor" name="pediatreId">${doctorOptions}</select>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>

                  <div data-role-field="pediatre" ${role === "pediatre" ? "" : "hidden"} style="display:contents">
                    <div class="field"><label for="regSpecialty">Spécialité <span class="req">*</span></label>
                      <select id="regSpecialty" name="specialty">${PC.config.specialties.map((s) => `<option>${U.esc(s)}</option>`).join("")}</select>
                    </div>
                    <div class="field"><label for="regInas">N° d'agrément (INAS)</label><input id="regInas" name="inas" placeholder="14 2026 000"></div>
                    <div class="field field--full"><label for="regClinic">Adresse du cabinet <span class="req">*</span></label>
                      <div class="input-wrap">${icon("building-2")}<input id="regClinic" name="clinic" placeholder="Nom du cabinet — rue, quartier"></div>
                      <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                    </div>
                    <div class="field"><label for="regDistrict">Quartier <span class="req">*</span></label>
                      <select id="regDistrict" name="district">${PC.config.districts.map((d) => `<option>${U.esc(d)}</option>`).join("")}</select>
                    </div>
                    <div class="field"><label for="regExperience">Années d'expérience</label><input id="regExperience" name="experience" type="number" min="0" max="50" value="5"></div>
                    <div class="field"><label for="regFee">Tarif consultation (DA)</label><input id="regFee" name="fee" type="number" min="0" step="100" value="1500"></div>
                    <div class="field"><label for="regBio">Présentation</label><input id="regBio" name="bio" placeholder="Quelques mots sur votre pratique"></div>
                  </div>

                  <div class="field field--full"><label for="regPassword">Mot de passe <span class="req">*</span></label>
                    <div class="input-wrap has-toggle">${icon("lock")}
                      <input id="regPassword" name="password" type="password" placeholder="Au moins 6 caractères" autocomplete="new-password" data-pw>
                      <button type="button" class="pw-toggle" data-pw-toggle aria-label="Afficher le mot de passe">${icon("eye")}</button>
                    </div>
                    <div class="pw-strength" data-pw-strength data-level="0"><i></i><i></i><i></i><i></i></div>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>
                  <div class="field field--full"><label for="regConfirm">Confirmer le mot de passe <span class="req">*</span></label>
                    <div class="input-wrap has-toggle">${icon("lock")}
                      <input id="regConfirm" name="confirm" type="password" placeholder="Répétez le mot de passe" autocomplete="new-password">
                      <button type="button" class="pw-toggle" data-pw-toggle aria-label="Afficher le mot de passe">${icon("eye")}</button>
                    </div>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>
                  <div class="field field--full">
                    <label class="checkbox-row"><input type="checkbox" name="terms" id="regTerms"> J'accepte que mes données de démonstration soient enregistrées dans mon navigateur. <span class="req">*</span></label>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span>
                  </div>
                  <div class="field field--full">
                    <button class="btn btn-primary btn-lg btn-block" type="submit" id="registerSubmit">${icon("user-plus")} Créer mon compte</button>
                  </div>
                </div>
              </form>
              <p class="auth-switch">Vous avez déjà un compte ? <a href="login.html">Se connecter</a></p>
              <p class="auth-footnote">Les comptes pédiatres doivent être validés par l'administrateur avant la première connexion. Les mots de passe sont hachés (démonstration non sécurisée).</p>
            </div>
          </div>
        </div>
      </div>`;
    PC.icons();

    const syncRoleFields = () => {
      root.querySelectorAll("[data-role-field]").forEach((el) => {
        const show = el.getAttribute("data-role-field") === role;
        /* `hidden` seul ne suffit pas : le style inline `display:contents`
           écraserait la règle UA et laisserait les champs visibles. */
        el.hidden = !show;
        el.style.display = show ? "contents" : "none";
      });
      const meta = roleMeta[role];
      document.getElementById("regTitle").textContent = meta.title;
      document.getElementById("regSub").textContent = meta.sub;
      root.querySelectorAll("[data-role]").forEach((t) => t.classList.toggle("active", t.getAttribute("data-role") === role));
    };
    syncRoleFields();

    root.querySelectorAll("[data-role]").forEach((tab) => {
      tab.addEventListener("click", () => {
        role = tab.getAttribute("data-role");
        syncRoleFields();
        PC.ui.clearErrors(document.getElementById("registerForm"));
      });
    });

    const form = document.getElementById("registerForm");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const rules = [
        { name: "lastName", required: true },
        { name: "firstName", required: true },
        { name: "email", required: true, checks: [PC.ui.rules.email] },
        { name: "phone", required: true, checks: [PC.ui.rules.phone] },
        { name: "password", required: true, checks: [PC.ui.rules.password] },
        { name: "confirm", required: true, checks: [PC.ui.rules.match("password", "Les mots de passe")] }
      ];
      if (role === "secretaire") rules.push({ name: "pediatreId", required: true });
      if (role === "pediatre") {
        rules.push({ name: "clinic", required: true });
        rules.push({ name: "district", required: true });
      }
      const result = PC.ui.validate(form, rules);
      const terms = form.querySelector("#regTerms");
      if (!result.ok) return;
      if (!terms.checked) {
        PC.ui.alertBox(form, "Veuillez accepter l'enregistrement local des données de démonstration.", "error");
        terms.closest(".field").classList.add("has-error");
        return;
      }
      if (PC.RegistrationService.emailExists(result.values.email)) {
        PC.ui.setError(form.elements.email, "Un compte existe déjà avec cette adresse e-mail.");
        PC.ui.alertBox(form, "Cette adresse e-mail est déjà utilisée. Connectez-vous ou utilisez une autre adresse.", "error");
        return;
      }
      const btn = document.getElementById("registerSubmit");
      btn.disabled = true;
      btn.innerHTML = `<span class="spinner"></span> Création du compte…`;
      setTimeout(() => {
        const response = PC.RegistrationService.register(role, result.values);
        if (!response.ok) {
          btn.disabled = false;
          btn.innerHTML = `${icon("user-plus")} Créer mon compte`;
          PC.icons();
          PC.ui.alertBox(form, response.error, "error");
          return;
        }
        if (response.pending) {
          PC.ui.open({
            size: "sm",
            title: "Demande d'inscription envoyée",
            body: `<div class="confirm-box">
                <div class="confirm-ic">${icon("clock")}</div>
                <p>Votre compte pédiatre a été créé avec le statut <b>En attente</b>. L'administrateur doit valider votre profil avant votre première connexion (démonstration).</p>
                <p class="mt-16" style="font-size:11.5px;color:var(--muted-light)">Identifiant : ${U.esc(response.user.email)} · Mot de passe : ${PC.config.demoPassword}</p>
              </div>`,
            foot: `<a class="btn btn-outline" href="login.html">Aller à la connexion</a>
                   <a class="btn btn-primary" href="dashboard-admin.html">Voir l'espace administrateur</a>`
          });
          return;
        }
        PC.ui.toast(response.message, "success", "Compte créé");
        const login = PC.auth.login(result.values.email, result.values.password);
        setTimeout(() => {
          if (login.ok) window.location.href = ROLE_HOME[role];
          else window.location.href = "login.html";
        }, 650);
      }, 520);
    });
  }

  /* --------------------------- Déconnexion --------------------------- */
  async function logout(confirmFirst = true) {
    if (confirmFirst) {
      const ok = await PC.ui.confirm({
        title: "Se déconnecter",
        message: "Vous allez quitter votre espace PediCare. Vos données de démonstration restent enregistrées dans ce navigateur.",
        confirmLabel: "Se déconnecter",
        icon: "log-out"
      });
      if (!ok) return;
    }
    PC.auth.logout();
    PC.ui.toast("Vous avez été déconnecté.", "success", "À bientôt");
    setTimeout(() => { window.location.href = "index.html"; }, 420);
  }

  function init() {
    if (document.getElementById("authRoot")) {
      if (document.body.dataset.auth === "login") renderLogin();
      if (document.body.dataset.auth === "register") renderRegister();
    }
  }

  return { init, renderLogin, renderRegister, logout, ROLE_HOME, DEMO_ACCOUNTS };
})();

document.addEventListener("DOMContentLoaded", () => {
  if (document.getElementById("authRoot")) PC.authUI.init();
});
