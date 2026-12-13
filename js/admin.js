/* ==========================================================================
   PediCare — admin.js
   Espace administrateur : synthèse, validation des pédiatres, gestion des
   comptes, utilisateurs de démonstration, messages et paramètres.
   ========================================================================== */
PC.adminDashboard = (() => {
  const U = PC.util;
  const icon = PC.icon;
  let user = null;
  let shell = null;

  const users = () => PC.db.repositories.users.all();
  const doctors = () => users().filter((u) => u.role === "pediatre");
  const pendingDoctors = () => doctors().filter((d) => d.status === "pending");

  const kpi = (label, value, ic, tone = "", foot = "") => `
    <div class="kpi-card">
      <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-icon ${tone}">${icon(ic)}</span></div>
      <div class="kpi-value">${value}</div>
      <div class="kpi-foot">${foot}</div>
    </div>`;

  const doctorRow = (d, { showValidation = true } = {}) => {
    const rating = PC.EvaluationService.summary(d.id);
    return `<tr>
      <td><div class="table-user">${PC.ui.avatar(d, "avatar--sm", d.photo)}<div><b>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b><small>${U.esc(d.email)}</small></div></div></td>
      <td>${U.esc(d.specialty)}<br><small style="color:var(--muted)">${U.esc(d.district)}</small></td>
      <td>${U.esc(d.phone)}</td>
      <td>${d.inas ? U.esc(d.inas) : "—"}</td>
      <td>${PC.ui.statusBadge(d.status === "active" ? "active" : d.status === "pending" ? "pending" : d.status === "rejected" ? "rejected" : "pending")}</td>
      <td>${rating.count ? `${rating.average.toFixed(1)} ★` : "—"}</td>
      <td class="table-actions">
        ${showValidation && d.status === "pending" ? `<button class="btn btn-primary btn-xs" data-validate="${d.id}">${icon("check")} Valider</button><button class="btn btn-danger btn-xs" data-reject="${d.id}">${icon("x")} Refuser</button>` : ""}
        ${d.status === "active" ? `<button class="btn btn-outline btn-xs" data-toggle-doctor="${d.id}">${icon("eye-off")} Suspendre</button>` : ""}
        ${d.status === "suspended" ? `<button class="btn btn-soft btn-xs" data-reactivate="${d.id}">${icon("rotate-ccw")} Réactiver</button>` : ""}
        <button class="btn btn-outline btn-xs" href="doctor.html?id=${d.id}" data-view-doctor="${d.id}">${icon("external-link")}</button>
      </td>
    </tr>`;
  };

  const views = {
    accueil: {
      title: "Tableau de bord",
      subtitle: "Vue globale de la plateforme",
      render: () => {
        const stats = PC.statistics.overview();
        const pending = pendingDoctors();
        const messages = PC.db.repositories.messages.all();
        const max = Math.max(...stats.last7.map((d) => d.count), 1);
        return `
          <div class="welcome-banner">
            <div class="wb-text">
              <small>Administration PediCare · ${U.formatDate(new Date())}</small>
              <h2>Bonjour ${U.esc(user.firstName)}, voici l'état de la plateforme</h2>
              <p>${pending.length ? `<b>${pending.length} demande(s)</b> d'inscription de pédiatre attendent une validation.` : "Toutes les demandes de pédiatres ont été traitées."} ${stats.todayAppointments} rendez-vous sont programmés aujourd'hui.</p>
              <div class="wb-meta">
                <span>${icon("stethoscope")} ${stats.activeDoctors} pédiatres actifs</span>
                <span>${icon("users")} ${stats.parents} parents</span>
                <span>${icon("calendar-check")} ${stats.appointments} rendez-vous</span>
              </div>
            </div>
            <div class="wb-illustration">${icon("shield-check")}</div>
          </div>
          <div class="kpi-grid">
            ${kpi("Pédiatres", `${stats.activeDoctors}<small>/${stats.doctors}</small>`, "stethoscope", "teal", `${stats.pendingDoctors} en attente de validation`)}
            ${kpi("Parents inscrits", stats.parents, "users-round", "", `${stats.secretaries} secrétaires`) }
            ${kpi("Rendez-vous", stats.appointments, "calendar-days", "violet", `${stats.todayAppointments} aujourd'hui`)}
            ${kpi("Note moyenne", `<span>${stats.averageRating ? stats.averageRating.toFixed(1) : "—"}</span><small>/5</small>`, "star", "amber", `${stats.evaluations} évaluations`)}
          </div>
          <div class="dash-grid dash-grid--2-1">
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("user-check")} Demandes de validation</h3><button class="btn btn-soft btn-sm" data-go="doctors">Gérer les pédiatres</button></div>
                ${pending.length ? `<div class="table-wrap" style="border:0">
                  <table class="data-table"><thead><tr><th>Pédiatre</th><th>Spécialité</th><th>Téléphone</th><th>Statut</th><th></th></tr></thead>
                  <tbody>${pending.map((d) => `<tr>
                    <td><div class="table-user">${PC.ui.avatar(d, "avatar--sm", d.photo)}<div><b>Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b><small>${U.esc(d.email)}</small></div></div></td>
                    <td>${U.esc(d.specialty)}</td>
                    <td>${U.esc(d.phone)}</td>
                    <td>${PC.ui.statusBadge("pending")}</td>
                    <td class="table-actions"><button class="btn btn-primary btn-xs" data-validate="${d.id}">Valider</button><button class="btn btn-danger btn-xs" data-reject="${d.id}">Refuser</button></td>
                  </tr>`).join("")}</tbody></table>
                </div>` : `<div class="panel-body">${PC.ui.emptyState({ icon: "shield-check", title: "Aucune demande en attente", text: "Toutes les inscriptions de pédiatres ont été validées ou refusées." })}</div>`}
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("chart-column")} Rendez-vous des 7 derniers jours</h3></div>
                <div class="panel-body">
                  <div class="bar-chart">
                    ${stats.last7.map((d, i) => `<div class="bar-row"><span>${d.label} ${U.parseISO(d.date).getDate()}</span><div class="bar-track"><div class="bar-fill ${i === 6 ? "teal" : ""}" style="width:${Math.round((d.count / max) * 100)}%"></div></div><b>${d.count}</b></div>`).join("")}
                  </div>
                </div>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("pie-chart")} Répartition des comptes</h3></div>
                <div class="panel-body">
                  <div class="donut-wrap" style="flex-direction:column;align-items:stretch">
                    <div style="display:flex;gap:18px;align-items:center">
                      ${(() => {
                        const total = stats.users || 1;
                        const parts = [
                          ["parents", "#2563eb"], ["doctors", "#14b8a6"], ["secretaries", "#f59e0b"]
                        ];
                        let acc = 0;
                        const stops = parts.map(([key, color]) => {
                          const start = acc;
                          acc += (stats[key] / total) * 100;
                          return `${color} ${start}% ${acc}%`;
                        });
                        return `<div class="donut" style="background:conic-gradient(${stops.join(",")})"><div class="donut-center"><b>${stats.users}</b><small>comptes</small></div></div>`;
                      })()}
                      <div class="donut-legend" style="flex:1">
                        <span><i style="background:#2563eb"></i>Parents<b>${stats.parents}</b></span>
                        <span><i style="background:#14b8a6"></i>Pédiatres<b>${stats.doctors}</b></span>
                        <span><i style="background:#f59e0b"></i>Secrétaires<b>${stats.secretaries}</b></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("mail")} Messages de contact</h3><button class="btn-link" data-go="messages">Voir tout</button></div>
                <div class="notif-list">
                  ${messages.slice(0, 3).map((m) => `<div class="notif-item ${m.read ? "" : "is-unread"}">
                    <span class="notif-ic violet">${icon("mail")}</span>
                    <div class="notif-body"><b>${U.esc(m.name)}</b><p>${U.esc(m.subject)}</p><small>${U.relative(m.createdAt)}</small></div>
                  </div>`).join("") || `<p class="field-hint" style="padding:16px">Aucun message.</p>`}
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("database")} État du système</h3></div>
                <div class="panel-body" style="font-size:12px;color:var(--muted);line-height:1.7">
                  <p>Stockage : <b>PostgreSQL</b> (source de vérité)</p>
                  <p>API : <b>${PC.api && PC.api.isOnline && PC.api.isOnline() ? "connectée" : "hors ligne"}</b></p>
                  <p>Rôles et droits vérifiés côté serveur à chaque requête.</p>
                  <p class="mt-16">Pour régénérer le jeu de démonstration, utilisez la commande
                    <code>npm run db:reset</code> sur le serveur : elle reconstruit le schéma et
                    recharge les données fictives.</p>
                </div>
              </div>
            </div>
          </div>`;
      }
    },

    doctors: {
      title: "Pédiatres",
      subtitle: "Validation et gestion des profils",
      render: () => `
        <div class="view-head">
          <div><h2>Comptes pédiatres</h2><p>Validez, suspendez ou réactivez les profils professionnels.</p></div>
          <div class="view-head-actions"><span class="badge badge--warn">${pendingDoctors().length} en attente</span></div>
        </div>
        <div class="admin-toolbar">
          <div class="seg" id="doctorSeg">
            <button class="is-active" data-doctor-filter="all">Tous</button>
            <button data-doctor-filter="pending">En attente</button>
            <button data-doctor-filter="active">Actifs</button>
            <button data-doctor-filter="rejected">Refusés</button>
            <button data-doctor-filter="suspended">Suspendus</button>
          </div>
          <label class="search-field" style="max-width:340px"><i data-lucide="search"></i><input type="search" id="doctorAdminSearch" placeholder="Rechercher un pédiatre…"></label>
        </div>
        <div class="panel"><div class="table-wrap" style="border:0">
          <table class="data-table">
            <thead><tr><th>Pédiatre</th><th>Spécialité</th><th>Téléphone</th><th>N° agrément</th><th>Statut</th><th>Note</th><th></th></tr></thead>
            <tbody id="doctorAdminBody"></tbody>
          </table>
        </div></div>
        <div class="notice-bar mt-24">${icon("shield-check")} <span>La validation active le profil dans l'annuaire public et génère automatiquement les créneaux des 21 prochains jours.</span></div>`,
      mount: () => {
        let filter = "all";
        let query = "";
        const renderTable = () => {
          const body = document.getElementById("doctorAdminBody");
          if (!body) return;
          const list = doctors()
            .filter((d) => filter === "all" || d.status === filter)
            .filter((d) => !query || U.normalize(`dr ${d.firstName} ${d.lastName} ${d.email} ${d.specialty}`).includes(query));
          body.innerHTML = list.length ? list.map((d) => doctorRow(d)).join("") : `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">Aucun pédiatre pour ce filtre.</td></tr>`;
          PC.icons();
        };
        renderTable();
        PC.util.$$("[data-doctor-filter]").forEach((btn) => {
          btn.addEventListener("click", () => {
            PC.util.$$("[data-doctor-filter]").forEach((b) => b.classList.remove("is-active"));
            btn.classList.add("is-active");
            filter = btn.getAttribute("data-doctor-filter");
            renderTable();
          });
        });
        const search = document.getElementById("doctorAdminSearch");
        if (search) search.addEventListener("input", U.debounce(() => { query = U.normalize(search.value); renderTable(); }, 150));
      }
    },

    users: {
      title: "Utilisateurs",
      subtitle: "Comptes parents, secrétaires et administrateurs",
      render: () => {
        const list = users().filter((u) => u.role !== "pediatre");
        return `
          <div class="view-head"><div><h2>Tous les comptes</h2><p>${list.length} compte(s) hors pédiatres.</p></div></div>
          <div class="admin-toolbar">
            <div class="seg" id="userSeg">
              <button class="is-active" data-user-filter="all">Tous</button>
              <button data-user-filter="parent">Parents</button>
              <button data-user-filter="secretaire">Secrétaires</button>
              <button data-user-filter="admin">Administrateurs</button>
            </div>
            <label class="search-field" style="max-width:320px"><i data-lucide="search"></i><input type="search" id="userSearch" placeholder="Rechercher un compte…"></label>
          </div>
          <div class="panel"><div class="table-wrap" style="border:0">
            <table class="data-table">
              <thead><tr><th>Utilisateur</th><th>Rôle</th><th>Téléphone</th><th>Enfants</th><th>Créé le</th><th>Dernière connexion</th><th></th></tr></thead>
              <tbody id="userBody"></tbody>
            </table>
          </div></div>`;
      },
      mount: () => {
        let filter = "all";
        let query = "";
        const renderTable = () => {
          const body = document.getElementById("userBody");
          if (!body) return;
          const list = users()
            .filter((u) => u.role !== "pediatre")
            .filter((u) => filter === "all" || u.role === filter)
            .filter((u) => !query || U.normalize(`${u.firstName} ${u.lastName} ${u.email}`).includes(query));
          body.innerHTML = list.length ? list.map((u) => `<tr>
            <td><div class="table-user">${PC.ui.avatar(u, "avatar--sm")}<div><b>${U.esc(u.firstName)} ${U.esc(u.lastName)}</b><small>${U.esc(u.email)}</small></div></div></td>
            <td><span class="badge ${u.role === "parent" ? "badge--blue" : u.role === "secretaire" ? "badge--warn" : "badge--violet"}">${U.esc(PC.config.roleLabels[u.role])}</span></td>
            <td>${U.esc(u.phone || "—")}</td>
            <td>${u.role === "parent" ? (u.childrenIds || []).length : "—"}</td>
            <td>${U.formatDateShort(u.createdAt)}</td>
            <td>${u.lastLoginAt ? U.relative(u.lastLoginAt) : "<span class='text-muted'>Jamais</span>"}</td>
            <td class="table-actions"><button class="btn btn-soft btn-xs" data-user-info="${u.id}">${icon("eye")}</button></td>
          </tr>`).join("") : `<tr><td colspan="7" style="text-align:center;padding:28px;color:var(--muted)">Aucun compte pour ce filtre.</td></tr>`;
          PC.icons();
        };
        renderTable();
        PC.util.$$("[data-user-filter]").forEach((btn) => {
          btn.addEventListener("click", () => {
            PC.util.$$("[data-user-filter]").forEach((b) => b.classList.remove("is-active"));
            btn.classList.add("is-active");
            filter = btn.getAttribute("data-user-filter");
            renderTable();
          });
        });
        const search = document.getElementById("userSearch");
        if (search) search.addEventListener("input", U.debounce(() => { query = U.normalize(search.value); renderTable(); }, 150));
      }
    },

    messages: {
      title: "Messages",
      subtitle: "Boîte de réception du formulaire de contact",
      render: () => {
        const list = PC.db.repositories.messages.all().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
        return `
          <div class="view-head"><div><h2>Messages reçus</h2><p>${list.length} message(s) · simulés localement.</p></div></div>
          ${list.length ? `<div class="stack-20">${list.map((m) => `
            <div class="panel">
              <div class="panel-head">
                <div>
                  <h3>${icon("mail")} ${U.esc(m.subject)}</h3>
                  <p>${U.esc(m.name)} · ${U.esc(m.email)} · ${U.relative(m.createdAt)}</p>
                </div>
                <div class="flex gap-8" style="display:flex;gap:6px">
                  <a class="btn btn-outline btn-sm" href="mailto:${U.esc(m.email)}">${icon("reply")} Répondre</a>
                  <button class="btn btn-danger btn-sm" data-delete-message="${m.id}">${icon("trash-2")}</button>
                </div>
              </div>
              <div class="panel-body"><p style="font-size:13px;color:#45566e;line-height:1.75">${U.esc(m.message)}</p></div>
            </div>`).join("")}</div>` : PC.ui.emptyState({ icon: "inbox", title: "Boîte de réception vide", text: "Les messages envoyés depuis le formulaire de contact apparaîtront ici." })}
          <div class="notice-bar mt-24">${icon("info")} <span>Ces messages sont stockés dans votre navigateur. Aucun envoi d'e-mail réel n'est effectué.</span></div>`;
      },
      mount: () => {
        document.querySelectorAll("[data-delete-message]").forEach((btn) => {
          btn.addEventListener("click", async () => {
            const ok = await PC.ui.confirm({ title: "Supprimer ce message ?", message: "Le message sera définitivement supprimé de la boîte de réception locale.", confirmLabel: "Supprimer", tone: "danger", icon: "trash-2" });
            if (!ok) return;
            PC.db.repositories.messages.remove(btn.getAttribute("data-delete-message"));
            PC.ui.toast("Message supprimé.", "success");
            shell.route("messages");
          });
        });
      }
    },

    statistics: {
      title: "Statistiques",
      subtitle: "Indicateurs globaux de la plateforme",
      render: () => {
        const stats = PC.statistics.overview();
        const perDoctor = PC.statistics.perDoctor();
        const districts = {};
        PC.pediatricians.all({ includePending: true }).forEach((d) => { districts[d.district] = (districts[d.district] || 0) + 1; });
        const districtList = Object.entries(districts).sort((a, b) => b[1] - a[1]);
        const maxDistrict = Math.max(...districtList.map((d) => d[1]), 1);
        return `
          <div class="view-head"><div><h2>Statistiques de la plateforme</h2><p>Données de démonstration calculées en temps réel.</p></div></div>
          <div class="kpi-grid">
            ${kpi("Comptes", stats.users, "users-round")}
            ${kpi("Rendez-vous", stats.appointments, "calendar-days", "teal", `${stats.completed} terminés`)}
            ${kpi("Annulations", stats.cancelled, "calendar-x", "rose", `${stats.appointments ? Math.round((stats.cancelled / stats.appointments) * 100) : 0}%`)}
            ${kpi("Revenus simulés", U.money(stats.revenue), "wallet", "amber", "Consultations terminées")}
          </div>
          <div class="dash-grid dash-grid--1-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("map")} Pédiatres par quartier</h3></div>
              <div class="panel-body">
                <div class="bar-chart">
                  ${districtList.map(([name, count]) => `<div class="bar-row"><span title="${U.esc(name)}" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${U.esc(name)}</span><div class="bar-track"><div class="bar-fill teal" style="width:${Math.round((count / maxDistrict) * 100)}%"></div></div><b>${count}</b></div>`).join("")}
                </div>
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("award")} Performance par pédiatre</h3></div>
              <div class="table-wrap" style="border:0">
                <table class="data-table">
                  <thead><tr><th>Pédiatre</th><th>RDV</th><th>Terminés</th><th>Note</th></tr></thead>
                  <tbody>
                    ${perDoctor.sort((a, b) => b.appointments - a.appointments).map((row) => `<tr>
                      <td><div class="table-user">${PC.ui.avatar(row.doctor, "avatar--sm", row.doctor.photo)}<div><b>Dr. ${U.esc(row.doctor.lastName)}</b><small>${U.esc(row.doctor.district)}</small></div></div></td>
                      <td>${row.appointments}</td>
                      <td>${row.completed}</td>
                      <td>${row.rating ? `${row.rating.toFixed(1)} ★` : "—"}</td>
                    </tr>`).join("")}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div class="panel mt-24">
            <div class="panel-head"><h3>${icon("activity")} Activité récente de la plateforme</h3></div>
            <div class="notif-list">
              ${PC.appointments.all().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 6).map((a) => `<div class="notif-item">
                <span class="notif-ic ${a.status === "cancelled" ? "rose" : "teal"}">${icon(a.status === "cancelled" ? "calendar-x" : "calendar-check")}</span>
                <div class="notif-body"><b>${U.esc(a.childName)} — ${U.esc(a.docteurName)}</b><p>${U.formatDate(a.date)} à ${a.heure} · ${a.status === "cancelled" ? "annulé" : "réservé"}</p><small>${U.relative(a.createdAt)}</small></div>
                ${PC.ui.statusBadge(a.status)}
              </div>`).join("")}
            </div>
          </div>`;
      }
    },

    settings: {
      title: "Paramètres",
      subtitle: "Configuration de la démonstration",
      render: () => {
        const online = PC.api && typeof PC.api.isOnline === "function" ? PC.api.isOnline() : null;
        const st = systemStats || { users: 0, children: 0, slots: 0, appointments: 0, evaluations: 0, notifications: 0 };
        return `
          <div class="view-head"><div><h2>Paramètres de la plateforme</h2><p>État du stockage, de l'API et rappels d'exploitation.</p></div></div>
          <div class="dash-grid dash-grid--1-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("database")} Système de données</h3></div>
              <div class="panel-body">
                <div class="recap-grid" style="grid-template-columns:1fr 1fr">
                  <div class="recap-item"><small>Source de vérité</small><b>PostgreSQL</b></div>
                  <div class="recap-item"><small>API</small><b>${online === null ? "—" : online ? "Connectée" : "Hors ligne"}</b></div>
                  <div class="recap-item"><small>Comptes</small><b data-stat="users">${st.users}</b></div>
                  <div class="recap-item"><small>Enfants</small><b data-stat="children">${st.children}</b></div>
                  <div class="recap-item"><small>Créneaux</small><b data-stat="slots">${st.slots}</b></div>
                  <div class="recap-item"><small>Rendez-vous</small><b data-stat="appointments">${st.appointments}</b></div>
                  <div class="recap-item"><small>Évaluations</small><b data-stat="evaluations">${st.evaluations}</b></div>
                  <div class="recap-item"><small>Notifications</small><b data-stat="notifications">${st.notifications}</b></div>
                </div>
                <div class="alert alert--info mt-24" style="font-size:12.5px;line-height:1.7">
                  ${icon("info")}
                  <div>
                    <b>Réinitialisation de la démonstration</b><br>
                    Les données ne sont plus stockées dans le navigateur : toute restauration passe par
                    la commande serveur <code>npm run db:reset</code> (schéma reconstruit, jeu fictif rechargé).
                    Une opération destructrice n'est volontairement pas exposée depuis l'interface web.
                  </div>
                </div>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("info")} À propos de la plateforme</h3></div>
                <div class="panel-body" style="font-size:12.5px;color:var(--muted);line-height:1.8">
                  <p><b style="color:var(--navy)">PediCare</b> — plateforme de démonstration universitaire.</p>
                  <p>Interface : HTML5, CSS3, JavaScript ES6+ (aucun framework).</p>
                  <p>Serveur : Node.js / Express, API REST <code>/api/v1</code>.</p>
                  <p>Persistance : PostgreSQL (source de vérité unique).</p>
                  <p>Sécurité : sessions HTTP-only, rôles et périmètres vérifiés côté serveur.</p>
                  <p>PDF : bibliothèque jsPDF, générée côté navigateur.</p>
                  <p>Version des données : ${PC.config.seedVersion}</p>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("shield-check")} Comptes de démonstration</h3></div>
                <div class="panel-body" style="display:grid;gap:8px">
                  ${PC.authUI.DEMO_ACCOUNTS.map((a) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:12px;padding:7px 0;border-bottom:1px solid var(--line)">
                    <span><b style="color:var(--navy)">${a.label}</b><br><small style="color:var(--muted)">${a.email}</small></span>
                    <span style="color:var(--muted)">${PC.config.demoPassword}</span>
                  </div>`).join("")}
                </div>
              </div>
            </div>
          </div>`;
      },
      mount: () => {
        loadSystemStats();
        const btn = document.querySelector("[data-view-storage]");
        if (btn) btn.addEventListener("click", () => {
          const data = PC.db.snapshot();
          const safe = {
            ...data,
            users: (data.users || []).map((u) => ({ ...u, passwordHash: "••••••••" }))
          };
          PC.ui.open({
            title: "Données stockées localement",
            subtitle: "Aperçu de la base de démonstration (mots de passe masqués)",
            size: "lg",
            body: `<pre style="font-size:11px;line-height:1.6;background:#0f2544;color:#c7e4ff;padding:16px;border-radius:12px;overflow:auto;max-height:56vh">${U.esc(JSON.stringify(safe, null, 2))}</pre>`,
            foot: `<button class="btn btn-outline" data-copy-json>${icon("copy")} Copier</button><button class="btn btn-primary" data-modal-close>Fermer</button>`,
            onMount: (dialog) => {
              const copy = dialog.querySelector("[data-copy-json]");
              if (copy) copy.addEventListener("click", async () => {
                const ok = await U.copy(JSON.stringify(safe, null, 2));
                PC.ui.toast(ok ? "JSON copié." : "Copie impossible.", ok ? "success" : "error");
              });
            }
          });
        });
      }
    }
  };

  /* --------------------------- Actions --------------------------- */
  function viewDoctor(id) {
    const d = PC.db.repositories.users.find(id);
    if (!d) return;
    PC.ui.open({
      title: `Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}`,
      subtitle: `${U.esc(d.specialty)} · ${U.esc(d.district)}, Tiaret`,
      size: "md",
      body: `<div class="recap-grid">
          <div class="recap-item"><small>E-mail</small><b>${U.esc(d.email)}</b></div>
          <div class="recap-item"><small>Téléphone</small><b>${U.esc(d.phone)}</b></div>
          <div class="recap-item"><small>Cabinet</small><b>${U.esc(d.clinic)}</b></div>
          <div class="recap-item"><small>N° d'agrément</small><b>${U.esc(d.inas || "—")}</b></div>
          <div class="recap-item"><small>Expérience</small><b>${d.experience} an(s)</b></div>
          <div class="recap-item"><small>Tarif</small><b>${U.money(d.fee)}</b></div>
          <div class="recap-item"><small>Statut</small>${PC.ui.statusBadge(d.status === "active" ? "active" : d.status === "pending" ? "pending" : d.status === "rejected" ? "rejected" : "pending")}</div>
          <div class="recap-item"><small>Inscrit le</small><b>${U.formatDate(d.createdAt)}</b></div>
        </div>
        <div class="notice-bar mt-24">${icon("info")} ${U.esc(d.bio || "Aucune présentation fournie.")}</div>`,
      foot: `<a class="btn btn-outline" href="doctor.html?id=${d.id}">${icon("external-link")} Fiche publique</a>
        ${d.status === "pending" ? `<button class="btn btn-danger" data-reject="${d.id}">Refuser</button><button class="btn btn-primary" data-validate="${d.id}">Valider</button>` : ""}
        ${d.status === "active" ? `<button class="btn btn-danger" data-toggle-doctor="${d.id}">Suspendre</button>` : ""}
        ${d.status === "suspended" ? `<button class="btn btn-primary" data-reactivate="${d.id}">Réactiver</button>` : ""}
        <button class="btn btn-ghost" data-modal-close>Fermer</button>`
    });
  }

  async function validate(id) {
    const d = PC.db.repositories.users.find(id);
    if (!d) return;
    const ok = await PC.ui.confirm({
      title: "Valider ce profil pédiatre ?",
      message: `Le profil du <b>Dr ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b> sera publié dans l'annuaire et ses créneaux seront générés.`,
      confirmLabel: "Valider le profil", icon: "shield-check"
    });
    if (!ok) return;
    const result = await PC.remote.validateDoctor(id);
    if (!result.ok) { PC.ui.toast(result.error, "error"); return; }
    PC.ui.toast("Profil validé et publié dans l'annuaire.", "success");
    shell.route(shell.currentView);
  }

  async function reject(id) {
    const d = PC.db.repositories.users.find(id);
    if (!d) return;
    const ok = await PC.ui.confirm({
      title: "Refuser cette inscription ?",
      message: `La demande du <b>Dr ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b> sera refusée.`,
      confirmLabel: "Refuser", tone: "danger", icon: "shield-x"
    });
    if (!ok) return;
    const result = await PC.remote.rejectDoctor(id, "Demande refusée par l'administrateur");
    if (!result.ok) { PC.ui.toast(result.error, "error"); return; }
    PC.ui.toast("Demande d'inscription refusée.", "success");
    shell.route(shell.currentView);
  }

  async function toggleDoctor(id) {
    const d = PC.db.repositories.users.find(id);
    if (!d) return;
    if (d.status === "active") {
      const ok = await PC.ui.confirm({ title: "Suspendre ce compte ?", message: `Le profil du Dr ${U.esc(d.lastName)} sera retiré de l'annuaire public.`, confirmLabel: "Suspendre", tone: "danger", icon: "eye-off" });
      if (!ok) return;
      const result = await PC.remote.suspendUser(id, "Suspension prononcée par l'administrateur");
      if (!result.ok) { PC.ui.toast(result.error, "error"); return; }
      PC.ui.toast("Compte suspendu.", "success");
    } else {
      const result = await PC.remote.reactivateUser(id);
      if (!result.ok) { PC.ui.toast(result.error, "error"); return; }
      PC.ui.toast("Compte réactivé.", "success");
    }
    shell.route(shell.currentView);
  }

  /**
   * Statistiques réelles du serveur. Les valeurs sont écrites directement dans
   * le panneau (pas de re-rendu global) : la vue reste stable pendant le
   * chargement et aucun chiffre du cache navigateur n'est affiché.
   */
  let systemStats = null;
  async function loadSystemStats() {
    if (!PC.api || !PC.api.admin) return;
    try {
      const payload = await PC.api.admin.dashboard();
      const data = payload.data || payload;
      systemStats = {
        users: data.users?.total ?? 0,
        children: data.children ?? 0,
        slots: data.slots
          ? Object.values(data.slots).reduce((sum, n) => sum + n, 0)
          : (data.appointmentSlots ?? 0),
        appointments: data.appointments?.total ?? 0,
        evaluations: data.evaluations?.count ?? 0,
        notifications: data.notifications ?? 0,
      };
      Object.entries(systemStats).forEach(([key, value]) => {
        const el = document.querySelector(`[data-stat="${key}"]`);
        if (el) el.textContent = String(value);
      });
    } catch (_e) {
      // En cas d'échec, afficher un tiret plutôt qu'un faux zéro.
      document.querySelectorAll("[data-stat]").forEach((el) => { el.textContent = "—"; });
    }
  }

  function bindDelegation() {
    document.addEventListener("click", (e) => {
      const get = (attr) => e.target.closest(`[${attr}]`);
      const go = e.target.closest("[data-go]");
      if (go) { shell.goTo(go.getAttribute("data-go")); return; }
      const validateBtn = get("data-validate");
      if (validateBtn) { validate(validateBtn.getAttribute("data-validate")); return; }
      const rejectBtn = get("data-reject");
      if (rejectBtn) { reject(rejectBtn.getAttribute("data-reject")); return; }
      const toggleBtn = get("data-toggle-doctor");
      if (toggleBtn) { toggleDoctor(toggleBtn.getAttribute("data-toggle-doctor")); return; }
      const reactivate = get("data-reactivate");
      if (reactivate) { toggleDoctor(reactivate.getAttribute("data-reactivate")); return; }
      const viewBtn = get("data-view-doctor");
      if (viewBtn) { viewDoctor(viewBtn.getAttribute("data-view-doctor")); return; }
      const userInfo = get("data-user-info");
      if (userInfo) {
        const u = PC.db.repositories.users.find(userInfo.getAttribute("data-user-info"));
        if (!u) return;
        PC.ui.open({
          title: `${U.esc(u.firstName)} ${U.esc(u.lastName)}`,
          subtitle: PC.config.roleLabels[u.role],
          body: `<div class="recap-grid">
              <div class="recap-item"><small>E-mail</small><b>${U.esc(u.email)}</b></div>
              <div class="recap-item"><small>Téléphone</small><b>${U.esc(u.phone || "—")}</b></div>
              <div class="recap-item"><small>Adresse</small><b>${U.esc(u.address || "—")}</b></div>
              <div class="recap-item"><small>Inscrit le</small><b>${U.formatDate(u.createdAt)}</b></div>
              ${u.role === "parent" ? `<div class="recap-item"><small>Enfants</small><b>${(u.childrenIds || []).length}</b></div>
              <div class="recap-item"><small>Rendez-vous</small><b>${PC.appointments.forParent(u.id).length}</b></div>` : ""}
              ${u.role === "secretaire" ? `<div class="recap-item"><small>Pédiatre associé</small><b>${U.esc((PC.db.repositories.users.find(u.pediatreId) || {}).lastName || "—")}</b></div>` : ""}
            </div>`,
          foot: `<button class="btn btn-primary" data-modal-close>Fermer</button>`
        });
        return;
      }
    });
  }

  function init() {
    const account = PC.shell.requireRole("admin");
    if (!account) return;
    user = account;
    bindDelegation();
    shell = PC.shell.mount({
      user,
      defaultView: "accueil",
      nav: [
        { id: "accueil", label: "Tableau de bord", icon: "layout-dashboard" },
        { id: "doctors", label: "Pédiatres", icon: "stethoscope", badge: pendingDoctors().length || "", badgeClass: "sl-badge--danger" },
        { id: "users", label: "Utilisateurs", icon: "users-round" },
        { id: "messages", label: "Messages", icon: "mail" },
        { id: "statistics", label: "Statistiques", icon: "chart-column" },
        { id: "settings", label: "Paramètres", icon: "settings" }
      ],
      views: {
        ...views,
        notifications: {
          title: "Notifications",
          subtitle: "Alertes administratives",
          render: () => `
            <div class="view-head"><div><h2>Notifications</h2><p>Demandes d'inscription et messages.</p></div>
              <button class="btn btn-outline" data-read-all>${icon("check-check")} Tout marquer comme lu</button></div>
            <div class="panel"><div class="notif-list">
              ${PC.Notifications.forUser(user.id).map((n) => `<div class="notif-item ${n.read ? "" : "is-unread"}">
                <span class="notif-ic ${n.type === "warning" ? "amber" : "violet"}">${icon(n.type === "warning" ? "user-check" : "info")}</span>
                <div class="notif-body"><b>${U.esc(n.title)}</b><p>${U.esc(n.message)}</p><small>${U.relative(n.createdAt)}</small></div>
              </div>`).join("") || PC.ui.emptyState({ icon: "bell-off", title: "Aucune notification", text: "Les nouvelles demandes apparaîtront ici." })}
            </div></div>`
        }
      },
      onChange: () => {
        PC.icons();
      }
    });
    document.addEventListener("click", (e) => {
      if (e.target.closest("[data-read-all]")) {
        PC.remote.markAllNotificationsRead();
        PC.ui.toast("Notifications marquées comme lues.", "success");
        shell.route(shell.currentView);
      }
    });
  }

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => PC.adminDashboard.init());
