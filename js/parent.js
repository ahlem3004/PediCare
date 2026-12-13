/* ==========================================================================
   PediCare — parent.js
   Espace parent : accueil personnalisé, enfants, rendez-vous, réservation,
   documents (fiches PDF), évaluations, notifications, profil.
   ========================================================================== */
PC.parentDashboard = (() => {
  const U = PC.util;
  const icon = PC.icon;
  let user = null;
  let shell = null;

  const children = () => PC.Children.forParent(user.id);
  const appts = () => PC.appointments.forParent(user.id);
  const realAppts = () => appts().filter((a) => a.status !== "cancelled");

  /* ----------------------------- Blocs ----------------------------- */
  const apptCard = (a, { showActions = true } = {}) => {
    const date = U.parseISO(a.date);
    return `<article class="appt-card ${a.status === "cancelled" ? "is-cancelled" : ""}">
      <div class="appt-date"><small>${U.weekdayShort(date)}</small><b>${date.getDate()}</b><span>${U.MONTHS_SHORT[date.getMonth()]}</span></div>
      <div class="appt-main">
        <h4>${U.esc(a.childName)} ${PC.ui.statusBadge(a.status)}</h4>
        <div class="appt-meta">
          <span>${icon("stethoscope")} ${U.esc(a.docteurName)}</span>
          <span>${icon("clock")} ${U.esc(a.heure)}</span>
          <span>${icon("map-pin")} ${U.esc(a.district || a.clinic)}</span>
          <span class="appt-code">${icon("key-round")} ${U.esc(a.code)}</span>
        </div>
      </div>
      ${showActions ? `<div class="appt-actions">
        <button class="btn btn-outline btn-sm" data-appt-detail="${a.id}">${icon("eye")} Détails</button>
        <button class="btn btn-soft btn-sm" data-appt-pdf="${a.id}">${icon("download")} PDF</button>
        ${a.status === "confirmed" || a.status === "pending" ? `<button class="btn btn-danger btn-sm" data-appt-cancel="${a.id}">${icon("x")} Annuler</button>` : ""}
        ${a.status === "completed" && !PC.EvaluationService.hasEvaluated(a.id, user.id) ? `<button class="btn btn-teal btn-sm" data-appt-eval="${a.id}">${icon("star")} Évaluer</button>` : ""}
      </div>` : ""}
    </article>`;
  };

  const kpi = (label, value, ic, tone = "", foot = "") => `
    <div class="kpi-card">
      <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-icon ${tone}">${icon(ic)}</span></div>
      <div class="kpi-value">${value}</div>
      <div class="kpi-foot">${foot}</div>
    </div>`;

  const nextAppointmentBlock = () => {
    const next = PC.appointments.upcomingForParent(user.id)[0];
    if (!next) {
      return `<div class="next-appt" style="background:linear-gradient(120deg,#1e293b,#334155)">
        <span class="next-appt-label">${icon("calendar-x")} Aucun rendez-vous à venir</span>
        <h3>Votre prochain rendez-vous vous attend</h3>
        <div class="next-appt-row"><div><small>Conseil</small><b>Réservez un créneau chez l'un de nos pédiatres de démonstration</b></div></div>
        <div class="next-appt-foot"><a class="btn btn-white btn-sm" href="book.html">${icon("calendar-plus")} Prendre rendez-vous</a></div>
      </div>`;
    }
    const doctor = PC.pediatricians.find(next.pediatreId);
    const child = PC.Children.find(next.enfantId);
    return `<div class="next-appt">
      <span class="next-appt-label">${icon("calendar-check")} Prochain rendez-vous</span>
      <h3>${U.weekday(next.date)} ${U.formatDate(next.date)} · ${U.esc(next.heure)}</h3>
      <div class="next-appt-row">
        <div><small>Enfant</small><b>${U.esc(next.childName)}</b></div>
        <div><small>Pédiatre</small><b>${U.esc(next.docteurName)}</b></div>
        <div><small>Cabinet</small><b>${U.esc(next.clinic)}</b></div>
        <div><small>Statut</small><b>${next.status === "confirmed" ? "Confirmé" : "En attente"}</b></div>
        ${child ? `<div><small>Âge</small><b>${U.ageFromBirth(child.birthDate)}</b></div>` : ""}
      </div>
      <div class="next-appt-foot">
        <span class="code-chip">${icon("key-round")} ${U.esc(next.code)}</span>
        <div class="flex gap-8" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-white btn-sm" data-appt-pdf="${next.id}">${icon("download")} Fiche PDF</button>
          <button class="btn btn-outline btn-sm" style="border-color:rgba(255,255,255,.4);color:#fff;background:transparent" data-appt-detail="${next.id}">${icon("eye")} Détails</button>
        </div>
      </div>
      ${doctor ? "" : ""}
    </div>`;
  };

  const childCard = (c) => {
    const count = PC.Children.appointmentCount(c.id);
    return `<article class="child-card">
      <div class="child-head">
        <span class="child-avatar">${icon("baby")}</span>
        <div><b>${U.esc(c.firstName)} ${U.esc(c.lastName)}</b><small>${U.ageFromBirth(c.birthDate)} · ${c.sex === "F" ? "Fille" : "Garçon"}</small></div>
      </div>
      <div class="child-info">
        <div><span>Naissance</span><b>${U.formatDateNumeric(c.birthDate)}</b></div>
        <div><span>Poids</span><b>${U.esc(c.weight || "—")}</b></div>
        <div><span>Groupe sanguin</span><b>${U.esc(c.bloodType || "—")}</b></div>
        <div><span>Rendez-vous</span><b>${count}</b></div>
      </div>
      ${c.notes ? `<p style="font-size:11.5px;color:var(--muted);background:var(--blue-50);border-radius:8px;padding:7px 9px">${icon("notebook-pen")} ${U.esc(c.notes)}</p>` : ""}
      <div class="child-actions">
        <button class="btn btn-outline btn-sm" data-child-edit="${c.id}">${icon("pencil")} Modifier</button>
        <button class="btn btn-primary btn-sm" data-child-book="${c.id}">${icon("calendar-plus")} Réserver</button>
        <button class="btn btn-danger btn-sm" data-child-del="${c.id}" aria-label="Supprimer">${icon("trash-2")}</button>
      </div>
    </article>`;
  };

  const documentCard = (a) => {
    const date = U.parseISO(a.date);
    return `<article class="card card-pad" style="display:flex;gap:16px;align-items:flex-start">
      <span class="kpi-icon" style="width:44px;height:44px">${icon("file-text")}</span>
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <b style="font-size:13.5px">Fiche de confirmation — ${U.esc(a.childName)}</b>
          ${PC.ui.statusBadge(a.status)}
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:5px">
          ${U.formatDate(date)} à ${U.esc(a.heure)} · ${U.esc(a.docteurName)}<br>
          Code de vérification : <b style="color:var(--blue-700);letter-spacing:.05em">${U.esc(a.code)}</b>
        </p>
        <div class="flex gap-8 mt-16" style="display:flex;gap:8px;flex-wrap:wrap">
          <button class="btn btn-primary btn-sm" data-appt-pdf="${a.id}">${icon("download")} Télécharger le PDF</button>
          <button class="btn btn-outline btn-sm" data-appt-preview="${a.id}">${icon("eye")} Aperçu</button>
        </div>
        <p class="field-hint" style="margin-top:8px">Document de démonstration généré par jsPDF · non valable comme pièce officielle</p>
      </div>
    </article>`;
  };

  /* ----------------------------- Vues ----------------------------- */
  const views = {
    accueil: {
      title: "Tableau de bord",
      subtitle: "Vue d'ensemble de vos rendez-vous et de vos enfants",
      render: () => {
        const upcoming = PC.appointments.upcomingForParent(user.id);
        const stats = PC.appointments.stats();
        const my = appts();
        const kids = children();
        const next = upcoming[0];
        const unread = PC.Notifications.unread(user.id);
        return `
          <div class="welcome-banner">
            <div class="wb-text">
              <small>${U.weekday(new Date())} ${U.formatDate(new Date())}</small>
              <h2>Bonjour ${U.esc(user.firstName)}, comment va la famille ?</h2>
              <p>${upcoming.length
                ? `Vous avez <b>${upcoming.length} rendez-vous à venir</b>. ${next ? `Le prochain est le ${U.formatDate(next.date)} à ${next.heure} avec ${next.docteurName}.` : ""}`
                : "Vous n'avez pas de rendez-vous à venir. Prenez quelques minutes pour réserver un créneau chez un pédiatre de Tiaret."}</p>
              <div class="wb-meta">
                <span>${icon("baby")} ${kids.length} enfant${kids.length > 1 ? "s" : ""}</span>
                <span>${icon("calendar-check")} ${my.filter((a) => a.status === "completed").length} consultation(s) terminée(s)</span>
                <span>${icon("bell")} ${unread} notification(s)</span>
              </div>
            </div>
            <div class="wb-illustration">${icon("heart-pulse")}</div>
          </div>

          <div class="kpi-grid">
            ${kpi("Enfants suivis", kids.length, "baby", "teal", `${icon("check")} Profils enregistrés`)}
            ${kpi("Rendez-vous à venir", upcoming.length, "calendar-check", "", `${stats.pending} en attente de confirmation`)}
            ${kpi("Consultations terminées", my.filter((a) => a.status === "completed").length, "clipboard-check", "violet", `${icon("star")} Évaluations disponibles`)}
            ${kpi("Documents PDF", realAppts().length, "file-text", "amber", "Fiches de confirmation")}
          </div>

          <div class="dash-grid dash-grid--2-1">
            <div class="stack-20">
              ${nextAppointmentBlock()}
              <div class="panel">
                <div class="panel-head">
                  <h3>${icon("calendar-days")} Mes prochains rendez-vous</h3>
                  <button class="btn btn-soft btn-sm" data-go="appointments">Voir tous</button>
                </div>
                <div class="appt-list">
                  ${upcoming.length ? upcoming.slice(0, 3).map((a) => apptCard(a)).join("") : PC.ui.emptyState({
                    icon: "calendar-plus", title: "Aucun rendez-vous à venir",
                    text: "Choisissez un pédiatre et réservez un créneau disponible.",
                    action: `<a class="btn btn-primary" href="book.html">${icon("calendar-plus")} Prendre rendez-vous</a>`
                  })}
                </div>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head">
                  <h3>${icon("baby")} Mes enfants</h3>
                  <button class="btn btn-soft btn-sm" data-go="children">Gérer</button>
                </div>
                <div class="panel-body" style="display:grid;gap:12px">
                  ${kids.length ? kids.map((c) => `
                    <div style="display:flex;gap:12px;align-items:center;padding:10px;border:1px solid var(--line);border-radius:12px">
                      <span class="child-avatar" style="width:38px;height:38px;border-radius:11px">${icon("baby")}</span>
                      <div style="flex:1;min-width:0">
                        <b style="font-size:13px">${U.esc(c.firstName)} ${U.esc(c.lastName)}</b>
                        <small style="display:block;font-size:11px;color:var(--muted)">${U.ageFromBirth(c.birthDate)} · ${PC.Children.appointmentCount(c.id)} rendez-vous</small>
                      </div>
                      <button class="btn btn-outline btn-xs" data-child-book="${c.id}">${icon("plus")}</button>
                    </div>`).join("") : `<p class="field-hint">Ajoutez un enfant pour réserver plus rapidement.</p>`}
                  <button class="btn btn-outline btn-block" data-child-add>${icon("user-plus")} Ajouter un enfant</button>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("bell")} Notifications</h3><button class="btn-link" data-notifications>Tout voir</button></div>
                <div class="notif-list">
                  ${PC.Notifications.forUser(user.id).slice(0, 3).map((n) => `
                    <div class="notif-item ${n.read ? "" : "is-unread"}">
                      <span class="notif-ic ${n.type === "warning" ? "amber" : n.type === "success" ? "teal" : ""}">${icon(n.type === "warning" ? "triangle-alert" : n.type === "success" ? "circle-check-big" : n.type === "appointment" ? "calendar-check" : "info")}</span>
                      <div class="notif-body"><b>${U.esc(n.title)}</b><p>${U.esc(n.message.length > 110 ? n.message.slice(0, 110) + "…" : n.message)}</p><small>${U.relative(n.createdAt)}</small></div>
                    </div>`).join("") || `<p class="field-hint" style="padding:16px">Aucune notification.</p>`}
                </div>
              </div>
            </div>
          </div>

          <div class="dash-grid dash-grid--3 mt-32">
            <div class="panel">
              <div class="panel-head"><h3>${icon("stethoscope")} Pédiatres recommandés</h3><a class="panel-link" href="doctors.html">Annuaire ${icon("arrow-right")}</a></div>
              <div class="panel-body" style="display:grid;gap:10px">
                ${PC.pediatricians.publicList().slice(0, 3).map((d) => `
                  <a href="doctor.html?id=${d.id}" style="display:flex;gap:10px;align-items:center;padding:8px;border-radius:10px;border:1px solid var(--line)">
                    ${PC.ui.avatar(d, "avatar--sm", d.photo)}
                    <div style="min-width:0"><b style="font-size:12.5px;display:block">Dr. ${U.esc(d.firstName)} ${U.esc(d.lastName)}</b><small style="font-size:10.5px;color:var(--muted)">${U.esc(d.specialty)}</small></div>
                  </a>`).join("")}
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("lightbulb")} Conseils santé</h3></div>
              <div class="panel-body" style="display:grid;gap:12px">
                <div style="font-size:12.5px;color:var(--muted);line-height:1.7">${icon("thermometer")} Surveillez la fièvre au-delà de 38,5 °C chez le nourrisson et consultez rapidement.</div>
                <div style="font-size:12.5px;color:var(--muted);line-height:1.7">${icon("syringe")} Vérifiez le calendrier vaccinal de votre enfant avant chaque rentrée scolaire.</div>
                <div style="font-size:12.5px;color:var(--muted);line-height:1.7">${icon("clipboard-list")} Apportez le carnet de santé à chaque consultation.</div>
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("file-text")} Derniers documents</h3></div>
              <div class="panel-body" style="display:grid;gap:9px">
                ${realAppts().slice(0, 3).map((a) => `
                  <div style="display:flex;align-items:center;gap:9px;font-size:12px">
                    ${icon("file-check-2", "ic text-blue")}
                    <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">Fiche ${U.esc(a.childName)} · ${U.formatDateShort(a.date)}</span>
                    <button class="btn btn-soft btn-xs" data-appt-pdf="${a.id}">${icon("download")}</button>
                  </div>`).join("") || `<p class="field-hint">Aucun document disponible.</p>`}
              </div>
            </div>
          </div>`;
      }
    },

    appointments: {
      title: "Mes rendez-vous",
      subtitle: "Tous vos rendez-vous, présents et passés",
      render: () => {
        const list = appts();
        const filters = ["all", "pending", "confirmed", "completed", "cancelled"];
        return `
          <div class="view-head">
            <div><h2>Gestion des rendez-vous</h2><p>Téléchargez vos fiches, annulez un rendez-vous ou évaluez un pédiatre après la consultation.</p></div>
            <div class="view-head-actions">
              <a class="btn btn-primary" href="book.html">${icon("calendar-plus")} Nouveau rendez-vous</a>
            </div>
          </div>
          <div class="panel mb-24">
            <div class="panel-head" style="gap:10px;flex-wrap:wrap">
              <h3>${icon("filter")} Filtrer</h3>
              <div class="seg" id="apptSeg">
                ${filters.map((f) => `<button class="${f === "all" ? "is-active" : ""}" data-appt-filter="${f}">${f === "all" ? "Tous" : PC.config.statusLabels[f]}</button>`).join("")}
              </div>
            </div>
            <div class="appt-list" id="apptList"></div>
          </div>
          <div class="dash-grid dash-grid--1-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("chart-column")} Répartition</h3></div>
              <div class="panel-body">
                ${["confirmed", "pending", "completed", "cancelled"].map((s) => {
                  const count = list.filter((a) => a.status === s).length;
                  const pct = list.length ? Math.round((count / list.length) * 100) : 0;
                  return `<div class="bar-row mb-8"><span>${PC.config.statusLabels[s]}</span><div class="bar-track"><div class="bar-fill ${s === "completed" ? "teal" : s === "pending" ? "amber" : s === "cancelled" ? "violet" : ""}" style="width:${pct}%"></div></div><b>${count}</b></div>`;
                }).join("")}
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("info")} Bon à savoir</h3></div>
              <div class="panel-body" style="display:grid;gap:12px;font-size:12.5px;color:var(--muted);line-height:1.7">
                <p>${icon("clock")} L'annulation est possible jusqu'à 1 heure avant le rendez-vous.</p>
                <p>${icon("key-round")} Le code de vérification figure sur la fiche PDF et dans les détails du rendez-vous.</p>
                <p>${icon("star")} Après une consultation terminée, vous pouvez évaluer le pédiatre depuis cette page.</p>
              </div>
            </div>
          </div>`;
      },
      mount: () => {
        const renderList = (filter = "all") => {
          const mount = document.getElementById("apptList");
          if (!mount) return;
          const list = appts().filter((a) => filter === "all" || a.status === filter);
          mount.innerHTML = list.length ? list.map((a) => apptCard(a)).join("") : PC.ui.emptyState({
            icon: "calendar-x", title: "Aucun rendez-vous dans cette catégorie",
            text: "Changez de filtre ou prenez un nouveau rendez-vous.",
            action: `<a class="btn btn-primary" href="book.html">${icon("calendar-plus")} Prendre rendez-vous</a>`
          });
          PC.icons();
        };
        renderList();
        PC.util.$$("[data-appt-filter]").forEach((btn) => {
          btn.addEventListener("click", () => {
            PC.util.$$("[data-appt-filter]").forEach((b) => b.classList.remove("is-active"));
            btn.classList.add("is-active");
            renderList(btn.getAttribute("data-appt-filter"));
          });
        });
      }
    },

    book: {
      title: "Prendre rendez-vous",
      subtitle: "Réservez un créneau en 4 étapes",
      render: () => `
        <div class="view-head">
          <div><h2>Nouveau rendez-vous</h2><p>Choisissez un pédiatre, un enfant, une date et une heure. La disponibilité est vérifiée avant confirmation.</p></div>
          <div class="view-head-actions"><a class="btn btn-outline" href="doctors.html">${icon("stethoscope")} Parcourir l'annuaire</a></div>
        </div>
        <div id="parentBookingRoot"></div>`,
      mount: () => {
        const pendingChild = window.__pcBookingChild || "";
        window.__pcBookingChild = "";
        PC.booking.syncContext(user);
        PC.booking.reset();
        PC.booking.mount({
          containerId: "parentBookingRoot",
          user,
          childId: pendingChild,
          onCompleted: (appt) => {
            shell.route("appointments");
            setTimeout(() => {
              PC.ui.open({
                size: "sm",
                title: "Rendez-vous enregistré",
                body: `<div class="confirm-box">
                    <div class="confirm-ic">${icon("calendar-check")}</div>
                    <p>Votre rendez-vous du <b>${U.formatDate(appt.date)}</b> à <b>${appt.heure}</b> avec <b>${U.esc(appt.docteurName)}</b> a été ajouté à votre espace.</p>
                    <div class="code-display" style="margin-top:18px"><div><small>Code de vérification</small><b>${U.esc(appt.code)}</b></div><button class="btn btn-outline btn-sm" data-copy="${U.esc(appt.code)}">${icon("copy")} Copier</button></div>
                  </div>`,
                foot: `<a class="btn btn-outline" href="doctors.html">${icon("calendar-plus")} Nouveau rendez-vous</a><button class="btn btn-primary" data-modal-close>Fermer</button>`
              });
            }, 250);
          }
        });
      }
    },

    children: {
      title: "Mes enfants",
      subtitle: "Gérez les informations de vos enfants",
      render: () => {
        const kids = children();
        return `
          <div class="view-head">
            <div><h2>Informations des patients</h2><p>Les données de chaque enfant sont utilisées pour préremplir vos réservations et vos fiches PDF.</p></div>
            <div class="view-head-actions">
              <button class="btn btn-primary" data-child-add>${icon("user-plus")} Ajouter un enfant</button>
            </div>
          </div>
          ${kids.length ? `<div class="child-grid">${kids.map(childCard).join("")}</div>` : PC.ui.emptyState({
            icon: "baby", title: "Aucun enfant enregistré",
            text: "Ajoutez votre premier enfant pour réserver un rendez-vous chez un pédiatre.",
            action: `<button class="btn btn-primary" data-child-add>${icon("user-plus")} Ajouter un enfant</button>`
          })}
          <div class="notice-bar mt-24">
            ${icon("info")} <span>Les informations médicales sont stockées uniquement dans votre navigateur (démonstration). Aucune donnée n'est envoyée à un serveur.</span>
          </div>`;
      }
    },

    documents: {
      title: "Mes documents",
      subtitle: "Fiches de confirmation de rendez-vous",
      render: () => {
        const list = realAppts();
        return `
          <div class="view-head">
            <div><h2>Documents disponibles</h2><p>Chaque rendez-vous génère une fiche de confirmation PDF avec un code de vérification unique.</p></div>
          </div>
          ${list.length ? `<div class="grid-2">${list.map((a) => documentCard(a)).join("")}</div>` : PC.ui.emptyState({
            icon: "file-x", title: "Aucun document",
            text: "Vos fiches de confirmation apparaîtront ici après votre première réservation.",
            action: `<a class="btn btn-primary" href="book.html">${icon("calendar-plus")} Prendre rendez-vous</a>`
          })}
          <div class="notice-bar mt-24">${icon("shield-check")} <span>Les documents sont générés localement avec jsPDF. Ils reprennent le logo, le code de vérification, la date, l'heure et l'adresse du cabinet.</span></div>`;
      }
    },

    evaluations: {
      title: "Mes évaluations",
      subtitle: "Vos avis sur les pédiatres consultés",
      render: () => {
        const mine = PC.EvaluationService.forParent(user.id);
        const completed = appts().filter((a) => a.status === "completed");
        const pending = completed.filter((a) => !PC.EvaluationService.hasEvaluated(a.id, user.id));
        return `
          <div class="view-head"><div><h2>Évaluer les pédiatres</h2><p>Votre retour aide les autres familles de Tiaret. Les avis sont fictifs et de démonstration.</p></div></div>
          ${pending.length ? `<div class="panel mb-24">
            <div class="panel-head"><h3>${icon("star")} En attente d'évaluation</h3><span class="badge badge--warn">${pending.length}</span></div>
            <div class="appt-list">${pending.map((a) => apptCard(a)).join("")}</div>
          </div>` : ""}
          <div class="panel">
            <div class="panel-head"><h3>${icon("message-square")} Mes avis publiés</h3></div>
            <div class="panel-body">
              ${mine.length ? `<div class="review-list">${mine.map((e) => {
                const doc = PC.pediatricians.find(e.pediatreId);
                return `<div class="review">
                  <div class="review-head"><b>${doc ? `Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)}` : "Pédiatre"}</b><small>${U.relative(e.date)}</small></div>
                  <div style="margin-top:5px">${PC.ui.ratingStars(e.note)}</div>
                  <p>${U.esc(e.commentaire || "Avis sans commentaire.")}</p>
                </div>`;
              }).join("")}</div>` : `<p class="field-hint">Vous n'avez pas encore publié d'avis.</p>`}
            </div>
          </div>`;
      }
    },

    profile: {
      title: "Mon profil",
      subtitle: "Informations personnelles et sécurité du compte",
      render: () => `
        <div class="dash-grid dash-grid--1-1">
          <div class="panel">
            <div class="panel-head"><h3>${icon("user-round")} Informations personnelles</h3></div>
            <div class="panel-body">
              <form id="parentProfileForm" class="form-grid" novalidate>
                <div class="field"><label for="ppFirst">Prénom <span class="req">*</span></label><input id="ppFirst" name="firstName" value="${U.esc(user.firstName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field"><label for="ppLast">Nom <span class="req">*</span></label><input id="ppLast" name="lastName" value="${U.esc(user.lastName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field field--full"><label for="ppEmail">Adresse e-mail</label><input id="ppEmail" name="email" value="${U.esc(user.email)}" disabled></div>
                <div class="field"><label for="ppPhone">Téléphone <span class="req">*</span></label><input id="ppPhone" name="phone" value="${U.esc(user.phone)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field"><label for="ppAddress">Adresse</label><input id="ppAddress" name="address" value="${U.esc(user.address)}"></div>
                <div class="field field--full"><label class="checkbox-row"><input type="checkbox" name="notifyEmail" ${user.notifyEmail ? "checked" : ""}> Recevoir les notifications par e-mail (simulation)</label></div>
                <div class="field field--full"><label class="checkbox-row"><input type="checkbox" name="notifySms" ${user.notifySms ? "checked" : ""}> Recevoir les rappels par SMS (simulation)</label></div>
                <div class="field field--full"><button class="btn btn-primary" type="submit">${icon("save")} Enregistrer les modifications</button></div>
              </form>
            </div>
          </div>
          <div class="stack-20">
            <div class="panel">
              <div class="panel-head"><h3>${icon("lock")} Sécurité</h3></div>
              <div class="panel-body">
                <form id="parentPasswordForm" class="form-grid" novalidate>
                  <div class="field field--full"><label for="curPw">Mot de passe actuel <span class="req">*</span></label>
                    <div class="input-wrap has-toggle">${icon("lock")}<input id="curPw" name="current" type="password" data-pw><button type="button" class="pw-toggle" data-pw-toggle>${icon("eye")}</button></div>
                    <span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="newPw">Nouveau mot de passe <span class="req">*</span></label><input id="newPw" name="password" type="password"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="confPw">Confirmation <span class="req">*</span></label><input id="confPw" name="confirm" type="password"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field field--full"><button class="btn btn-outline" type="submit">${icon("key-round")} Modifier le mot de passe</button></div>
                </form>
              </div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("database")} Données de démonstration</h3></div>
              <div class="panel-body" style="font-size:12.5px;color:var(--muted);line-height:1.7">
                <p>Compte créé le ${U.formatDate(user.createdAt)}. Dernière connexion : ${user.lastLoginAt ? U.relative(user.lastLoginAt) : "—"}.</p>
                <button class="btn btn-danger btn-sm mt-16" data-reset-demo>${icon("rotate-ccw")} Réinitialiser les données de démonstration</button>
              </div>
            </div>
          </div>
        </div>`,
      mount: () => {
        const form = document.getElementById("parentProfileForm");
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const result = PC.ui.validate(form, [
            { name: "firstName", required: true },
            { name: "lastName", required: true },
            { name: "phone", required: true, checks: [PC.ui.rules.phone] }
          ]);
          if (!result.ok) return;
          const saved = await PC.remote.updateProfile({
            firstName: result.values.firstName.trim(), lastName: result.values.lastName.trim(),
            phone: result.values.phone, address: result.values.address,
            notifyEmail: form.elements.notifyEmail.checked, notifySms: form.elements.notifySms.checked
          });
          if (!saved.ok) { PC.ui.toast(saved.error, "error"); return; }
          user = PC.auth.current();
          PC.ui.toast("Profil mis à jour avec succès.", "success");
          refreshTopbarUser();
        });
        const pwForm = document.getElementById("parentPasswordForm");
        pwForm.addEventListener("submit", async (e) => {
          e.preventDefault();
          const result = PC.ui.validate(pwForm, [
            { name: "current", required: true },
            { name: "password", required: true, checks: [PC.ui.rules.password] },
            { name: "confirm", required: true, checks: [PC.ui.rules.match("password", "Les mots de passe")] }
          ]);
          if (!result.ok) return;
          const response = await PC.remote.changePassword(result.values.current, result.values.password);
          if (!response.ok) {
            PC.ui.setError(pwForm.elements.current, response.error);
            PC.ui.alertBox(pwForm, response.error, "error");
            return;
          }
          pwForm.reset();
          PC.ui.alertBox(pwForm, "Mot de passe modifié avec succès.", "success");
          PC.ui.toast("Mot de passe modifié.", "success");
        });
      }
    },

    notifications: {
      title: "Notifications",
      subtitle: "Rappels, confirmations et informations",
      render: () => `
        <div class="view-head"><div><h2>Toutes les notifications</h2><p>Notifications internes de démonstration liées à vos rendez-vous.</p></div>
          <div class="view-head-actions"><button class="btn btn-outline" data-read-all>${icon("check-check")} Tout marquer comme lu</button></div></div>
        <div class="panel"><div class="notif-list">
          ${PC.Notifications.forUser(user.id).map((n) => `
            <div class="notif-item ${n.read ? "" : "is-unread"}">
              <span class="notif-ic ${n.type === "warning" ? "amber" : n.type === "success" ? "teal" : ""}">${icon(n.type === "warning" ? "triangle-alert" : n.type === "success" ? "circle-check-big" : n.type === "appointment" ? "calendar-check" : "info")}</span>
              <div class="notif-body"><b>${U.esc(n.title)}</b><p>${U.esc(n.message)}</p><small>${U.relative(n.createdAt)}</small></div>
              ${n.read ? "" : `<span class="notif-unread-dot"></span>`}
            </div>`).join("") || PC.ui.emptyState({ icon: "bell-off", title: "Aucune notification", text: "Vous serez alerté ici à chaque réservation ou rappel." })}
        </div></div>`
    }
  };

  /* --------------------------- Actions --------------------------- */
  function refreshTopbarUser() {
    const holder = document.querySelector(".topbar-user");
    if (holder && user) {
      holder.innerHTML = `${PC.ui.avatar(user, "avatar", user.photo)}<div><b>${U.esc(user.firstName)} ${U.esc(user.lastName)}</b><small>${U.esc(PC.config.roleLabels[user.role])}</small></div>`;
    }
  }

  function apptDetail(id) {
    const a = appts().find((x) => x.id === id);
    if (!a) return;
    const doctor = PC.pediatricians.find(a.pediatreId);
    const child = PC.Children.find(a.enfantId);
    PC.ui.open({
      title: `Rendez-vous du ${U.formatDate(a.date)}`,
      subtitle: `${a.heure} · ${a.docteurName} · ${a.clinic}`,
      size: "md",
      body: `
        <div class="flex items-center justify-between mb-16" style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
          <span class="appt-code" style="font-size:13px;padding:5px 10px">${icon("key-round")} ${U.esc(a.code)}</span>
          ${PC.ui.statusBadge(a.status)}
        </div>
        <div class="recap-grid" style="grid-template-columns:1fr 1fr">
          <div class="recap-item"><small>Enfant</small><b>${U.esc(a.childName)}</b></div>
          <div class="recap-item"><small>Parent</small><b>${U.esc(a.parentName)}</b></div>
          <div class="recap-item"><small>Pédiatre</small><b>${U.esc(a.docteurName)}</b></div>
          <div class="recap-item"><small>Spécialité</small><b>${U.esc(doctor ? doctor.specialty : "—")}</b></div>
          <div class="recap-item"><small>Date</small><b>${U.weekday(a.date)} ${U.formatDate(a.date)}</b></div>
          <div class="recap-item"><small>Heure</small><b>${U.esc(a.heure)}</b></div>
          <div class="recap-item"><small>Motif</small><b>${U.esc(a.motif)}</b></div>
          <div class="recap-item"><small>Tarif</small><b>${U.money(a.fee)}</b></div>
          <div class="recap-item" style="grid-column:1/-1"><small>Adresse du cabinet</small><b>${U.esc(a.clinic)}</b></div>
          ${child ? `<div class="recap-item"><small>Âge de l'enfant</small><b>${U.ageFromBirth(child.birthDate)}</b></div><div class="recap-item"><small>Groupe sanguin</small><b>${U.esc(child.bloodType)}</b></div>` : ""}
        </div>
        <div class="notice-bar mt-24">${icon("info")} Présentez le code <b>${U.esc(a.code)}</b> au secrétariat le jour de la consultation.</div>`,
      foot: `<button class="btn btn-ghost" data-modal-close>Fermer</button>
             <button class="btn btn-outline" data-copy="${U.esc(a.code)}">${icon("copy")} Copier le code</button>
             <button class="btn btn-primary" data-appt-pdf="${a.id}">${icon("download")} Fiche PDF</button>`
    });
  }

  function downloadPdf(id, { preview = false } = {}) {
    const a = appts().find((x) => x.id === id) || PC.appointments.find(id);
    if (!a) { PC.ui.toast("Rendez-vous introuvable.", "error"); return; }
    const doctor = PC.pediatricians.find(a.pediatreId) || PC.db.repositories.users.find(a.pediatreId);
    const child = PC.Children.find(a.enfantId);
    const parent = PC.db.repositories.users.find(a.parentId);
    try {
      if (preview) {
        PC.ui.open({
          title: "Aperçu de la fiche PDF",
          subtitle: `${a.code} · ${a.childName} · ${U.formatDate(a.date)}`,
          size: "lg",
          body: `<div class="pdf-preview-wrap"><iframe id="pdfFrame" style="width:100%;max-width:640px;height:68vh;border:0;border-radius:8px;background:#fff;box-shadow:var(--shadow-lg)" title="Aperçu PDF"></iframe></div>`,
          foot: `<button class="btn btn-outline" data-modal-close>Fermer</button><button class="btn btn-primary" id="pvDownload">${icon("download")} Télécharger</button>`
        });
        const doc = PC.pdf.build({ appointment: a, doctor, child, parent });
        document.getElementById("pdfFrame").src = doc.output("bloburl");
        const dl = document.getElementById("pvDownload");
        if (dl) dl.addEventListener("click", () => downloadPdf(id));
      } else {
        const file = PC.pdf.download({ appointment: a, doctor, child, parent });
        PC.ui.toast(`Document téléchargé : ${file}`, "success", "Fiche PDF");
      }
    } catch (e) {
      PC.ui.toast(e.message, "error", "PDF indisponible");
    }
  }

  async function cancelAppointment(id) {
    const a = appts().find((x) => x.id === id);
    if (!a) return;
    if (a.timestamp - Date.now() < 3600000) {
      PC.ui.toast("Trop tard : l'annulation n'est plus possible moins d'une heure avant le rendez-vous.", "warn");
      return;
    }
    const ok = await PC.ui.confirm({
      title: "Annuler ce rendez-vous ?",
      message: `Le rendez-vous de <b>${U.esc(a.childName)}</b> le ${U.formatDate(a.date)} à ${a.heure} avec ${U.esc(a.docteurName)} sera annulé et le créneau redeviendra disponible.`,
      confirmLabel: "Annuler le rendez-vous",
      cancelLabel: "Conserver",
      tone: "danger",
      icon: "calendar-x"
    });
    if (!ok) return;
    const reason = "Annulation demandée par le parent";
    const response = await PC.remote.cancel(id, { by: "parent", reason });
    if (!response.ok) { PC.ui.toast(response.error, "error"); return; }
    PC.ui.toast("Rendez-vous annulé. Le créneau est de nouveau disponible.", "success");
    shell.route(shell.currentView);
  }

  function evaluate(apptId) {
    const a = appts().find((x) => x.id === apptId);
    if (!a) return;
    const doctor = PC.pediatricians.find(a.pediatreId);
    let note = 5;
    PC.ui.open({
      size: "sm",
      title: "Évaluer le pédiatre",
      subtitle: `${a.docteurName} · consultation du ${U.formatDate(a.date)}`,
      body: `<div class="confirm-box" style="text-align:center">
          <div style="display:flex;justify-content:center">${PC.ui.avatar(doctor || { firstName: "P", lastName: "C" }, "avatar--lg", doctor ? doctor.photo : "")}</div>
          <p class="mt-16" style="font-size:13px;color:var(--muted)">Comment s'est passée la consultation de <b>${U.esc(a.childName)}</b> ?</p>
          <div class="rating" style="justify-content:center;margin:18px 0" id="ratingStars">
            ${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="is-on" data-note="${n}" aria-label="${n} étoiles">${icon("star")}</button>`).join("")}
          </div>
          <div class="field" style="text-align:left">
            <label for="evalComment">Votre commentaire (facultatif)</label>
            <textarea id="evalComment" rows="3" placeholder="Accueil, écoute, explications…"></textarea>
          </div>
        </div>`,
      foot: `<button class="btn btn-outline" data-modal-close>Plus tard</button><button class="btn btn-primary" id="saveEval">${icon("star")} Publier mon avis</button>`,
      onMount: (dialog) => {
        const stars = dialog.querySelectorAll("[data-note]");
        const paint = (value) => stars.forEach((s) => s.classList.toggle("is-on", Number(s.getAttribute("data-note")) <= value));
        stars.forEach((s) => s.addEventListener("click", () => { note = Number(s.getAttribute("data-note")); paint(note); }));
        dialog.querySelector("#saveEval").addEventListener("click", async () => {
          const comment = dialog.querySelector("#evalComment").value.trim();
          const response = await PC.remote.evaluate(a.id, { note, commentaire: comment });
          if (!response.ok) { PC.ui.toast(response.error, "error"); return; }
          dialog.querySelector("[data-modal-close]").click();
          PC.ui.toast("Merci ! Votre évaluation a été publiée.", "success");
          shell.route(shell.currentView);
        });
        PC.icons();
      }
    });
    PC.icons();
  }

  function addChild() {
    PC.booking.childForm(null, () => {
      shell.route(shell.currentView);
    });
  }

  function editChild(id) {
    const child = PC.Children.find(id);
    if (!child) return;
    PC.booking.childForm(child, () => shell.route(shell.currentView));
  }

  async function deleteChild(id) {
    const child = PC.Children.find(id);
    if (!child) return;
    if (PC.Children.appointmentCount(id) > 0) {
      PC.ui.toast("Impossible de supprimer un enfant ayant déjà des rendez-vous enregistrés.", "warn");
      return;
    }
    const ok = await PC.ui.confirm({
      title: "Supprimer cet enfant ?",
      message: `Le profil de <b>${U.esc(child.firstName)} ${U.esc(child.lastName)}</b> sera définitivement supprimé de votre compte.`,
      confirmLabel: "Supprimer", tone: "danger", icon: "trash-2"
    });
    if (!ok) return;
    const result = await PC.remote.removeChild(id);
    if (!result.ok) { PC.ui.toast(result.error, "error"); return; }
    PC.ui.toast("Profil de l'enfant supprimé.", "success");
    shell.route(shell.currentView);
  }

  async function resetDemo() {
    const ok = await PC.ui.confirm({
      title: "Réinitialiser les données ?",
      message: "Toutes les données de démonstration (comptes, rendez-vous, enfants, évaluations) seront restaurées à leur état initial. Vous serez déconnecté.",
      confirmLabel: "Réinitialiser", tone: "danger", icon: "rotate-ccw"
    });
    if (!ok) return;
    PC.db.reset();
    PC.ui.toast("Données de démonstration réinitialisées.", "success");
    setTimeout(() => { window.location.href = "login.html"; }, 700);
  }

  /* --------------------------- Délégation --------------------------- */
  function bindDelegation() {
    document.addEventListener("click", (e) => {
      const target = (attr) => e.target.closest(`[${attr}]`);
      const go = e.target.closest("[data-go]");
      if (go) { shell.goTo(go.getAttribute("data-go")); return; }
      const detail = target("data-appt-detail");
      if (detail) { apptDetail(detail.getAttribute("data-appt-detail")); return; }
      const pdf = target("data-appt-pdf");
      if (pdf) { downloadPdf(pdf.getAttribute("data-appt-pdf")); return; }
      const prev = target("data-appt-preview");
      if (prev) { downloadPdf(prev.getAttribute("data-appt-preview"), { preview: true }); return; }
      const cancel = target("data-appt-cancel");
      if (cancel) { cancelAppointment(cancel.getAttribute("data-appt-cancel")); return; }
      const ev = target("data-appt-eval");
      if (ev) { evaluate(ev.getAttribute("data-appt-eval")); return; }
      const add = target("data-child-add");
      if (add) { addChild(); return; }
      const edit = target("data-child-edit");
      if (edit) { editChild(edit.getAttribute("data-child-edit")); return; }
      const del = target("data-child-del");
      if (del) { deleteChild(del.getAttribute("data-child-del")); return; }
      const book = target("data-child-book");
      if (book) {
        window.__pcBookingChild = book.getAttribute("data-child-book");
        shell.goTo("book");
        return;
      }
      const readAll = target("data-read-all");
      if (readAll) {
        PC.remote.markAllNotificationsRead();
        PC.ui.toast("Notifications marquées comme lues.", "success");
        shell.route(shell.currentView);
        return;
      }
      const reset = target("data-reset-demo");
      if (reset) { resetDemo(); return; }
      const logoutBtn = e.target.closest("[data-logout]");
      if (logoutBtn) return;
    });
  }

  function init() {
    const account = PC.shell.requireRole("parent");
    if (!account) return;
    user = account;
    PC.booking.syncContext(user);
    bindDelegation();
    shell = PC.shell.mount({
      user,
      defaultView: "accueil",
      nav: [
        { id: "accueil", label: "Tableau de bord", icon: "layout-dashboard" },
        { id: "appointments", label: "Mes rendez-vous", icon: "calendar-days" },
        { id: "book", label: "Prendre rendez-vous", icon: "calendar-plus" },
        { id: "children", label: "Mes enfants", icon: "baby" },
        { id: "documents", label: "Mes documents", icon: "file-text" },
        { id: "evaluations", label: "Mes évaluations", icon: "star" },
        { id: "profile", label: "Mon profil", icon: "user-round" }
      ],
      views,
      onChange: () => {
        /* le re-rendu et le montage de la vue sont gérés par PC.shell.refreshView */
        PC.booking.syncContext(user);
        PC.icons();
      }
    });
  }

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => PC.parentDashboard.init());
