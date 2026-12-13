/* ==========================================================================
   PediCare — secretary.js
   Espace secrétaire : planning général du cabinet, rendez-vous du jour,
   vérification du code patient, rappels / notifications, statistiques.
   ========================================================================== */
PC.secretaryDashboard = (() => {
  const U = PC.util;
  const icon = PC.icon;
  let user = null;
  let shell = null;
  let calendarDate = new Date();

  const cabinetDoctor = () => PC.pediatricians.find(user.pediatreId) || null;
  const appointments = () => PC.appointments.forSecretary(user.id)
    .sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));

  const kpi = (label, value, iconName, tone = "", foot = "") => `
    <div class="kpi-card">
      <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-icon ${tone}">${icon(iconName)}</span></div>
      <div class="kpi-value">${value}</div>
      <div class="kpi-foot">${foot}</div>
    </div>`;

  const todaySorted = () => PC.appointments.forDoctorOnDate(user.pediatreId, U.todayISO())
    .sort((a, b) => a.heure.localeCompare(b.heure));

  const appointmentRow = (a) => `
    <div class="appt-card">
      <div class="appt-date"><small>${U.weekdayShort(a.date)}</small><b>${U.parseISO(a.date).getDate()}</b><span>${U.MONTHS_SHORT[U.parseISO(a.date).getMonth()]}</span></div>
      <div class="appt-main">
        <h4>${U.esc(a.childName)} ${PC.ui.statusBadge(a.status)}</h4>
        <div class="appt-meta">
          <span>${icon("clock")} ${a.heure}</span>
          <span>${icon("user-round")} ${U.esc(a.parentName)}</span>
          <span>${icon("phone")} ${U.esc(a.phone || "—")}</span>
          <span class="appt-code">${icon("key-round")} ${U.esc(a.code)}</span>
        </div>
      </div>
      <div class="appt-actions">
        <button class="btn btn-outline btn-sm" data-appt-detail="${a.id}">${icon("eye")} Détails</button>
        ${a.status === "pending" ? `<button class="btn btn-primary btn-sm" data-appt-confirm="${a.id}">${icon("check")} Confirmer</button>` : ""}
        ${["pending", "confirmed"].includes(a.status) ? `<button class="btn btn-danger btn-sm" data-appt-cancel="${a.id}">${icon("x")}</button>` : ""}
      </div>
    </div>`;

  const calendarGrid = () => {
    const year = calendarDate.getFullYear();
    const month = calendarDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = startOffset - 1; i >= 0; i--) cells.push({ day: new Date(year, month, 0).getDate() - i, muted: true, date: U.isoDate(new Date(year, month - 1, new Date(year, month, 0).getDate() - i)) });
    for (let d = 1; d <= daysInMonth; d++) cells.push({ day: d, muted: false, date: U.isoDate(new Date(year, month, d)) });
    while (cells.length % 7 !== 0) cells.push({ day: cells.length - (startOffset + daysInMonth) + 1, muted: true, date: U.isoDate(new Date(year, month + 1, cells.length - (startOffset + daysInMonth) + 1)) });
    const all = appointments();
    return `<div class="cal-toolbar">
        <div class="cal-nav">
          <button class="icon-btn" data-cal-prev>${icon("chevron-left")}</button>
          <div class="cal-title">${U.MONTHS[month]} ${year}</div>
          <button class="icon-btn" data-cal-next>${icon("chevron-right")}</button>
          <button class="btn btn-soft btn-sm" data-cal-today>Aujourd'hui</button>
        </div>
      </div>
      <div class="cal-grid">
        ${PC.config.weekdaysShort.map((d) => `<div class="cal-dow">${d}</div>`).join("")}
        ${cells.map((c) => {
          const list = all.filter((a) => a.date === c.date && a.status !== "cancelled");
          return `<button class="cal-cell ${c.muted ? "is-muted" : ""} ${c.date === U.todayISO() ? "is-today" : ""}" data-cal-day="${c.date}">
            <div class="cal-num">${c.day}${list.length ? '<span class="cal-dot"></span>' : ""}</div>
            ${list.slice(0, 2).map((a) => `<span class="cal-event ${a.status === "confirmed" ? "teal" : "amber"}">${a.heure} ${U.esc(a.childName.split(" ")[0])}</span>`).join("")}
            ${list.length > 2 ? `<span class="cal-more">+${list.length - 2}</span>` : ""}
          </button>`;
        }).join("")}
      </div>`;
  };

  const views = {
    accueil: {
      title: "Tableau de bord",
      subtitle: "Vue d'ensemble du cabinet",
      render: () => {
        const doc = cabinetDoctor();
        const stats = PC.appointments.stats(user.pediatreId);
        const today = todaySorted();
        return `
          <div class="welcome-banner">
            <div class="wb-text">
              <small>${U.weekday(new Date())} ${U.formatDate(new Date())}</small>
              <h2>Bonjour ${U.esc(user.firstName)}, bienvenue au secrétariat</h2>
              <p>${doc ? `Cabinet du Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)} · ${U.esc(doc.clinic)}.` : "Aucun pédiatre associé."} ${today.length ? `<b>${today.length} patient(s)</b> attendu(s) aujourd'hui.` : "Aucun patient programmé aujourd'hui."}</p>
              <div class="wb-meta">
                <span>${icon("calendar-check")} ${stats.confirmed} confirmé(s)</span>
                <span>${icon("clock")} ${stats.pending} en attente</span>
                <span>${icon("users")} ${new Set(appointments().map((a) => a.parentName)).size} familles</span>
              </div>
            </div>
            <div class="wb-illustration">${icon("clipboard-list")}</div>
          </div>
          <div class="kpi-grid">
            ${kpi("Patients du jour", today.length, "users-round", "teal", "Liste mise à jour en direct")}
            ${kpi("Rendez-vous à venir", stats.upcoming, "calendar-check", "", "Toutes dates à venir")}
            ${kpi("En attente", stats.pending, "clock", "amber", "À confirmer avec le parent")}
            ${kpi("Total rendez-vous", stats.total, "calendar-days", "violet", "Depuis la création du cabinet")}
          </div>
          <div class="dash-grid dash-grid--2-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("users-round")} Patients attendus aujourd'hui</h3><button class="btn btn-soft btn-sm" data-go="patients">Voir la liste complète</button></div>
              ${today.length ? `<div class="patient-today-list">${today.map((a, i) => `
                  <div class="patient-today ${a.status === "completed" ? "is-done" : ""}">
                    <span class="pt-time">${a.heure}</span>
                    <div class="pt-main">
                      <b>${U.esc(a.childName)}</b>
                      <small>${U.esc(a.parentName)} · ${U.esc(a.motif)}</small>
                    </div>
                    <span class="pt-code">${U.esc(a.code)}</span>
                    ${PC.ui.statusBadge(a.status)}
                  </div>`).join("")}</div>`
                : PC.ui.emptyState({ icon: "calendar-check", title: "Aucun patient aujourd'hui", text: "La journée est libre. Vous pouvez consulter le planning de la semaine." })}
            </div>
            <div class="stack-20">
              <div class="panel verify-panel">
                <div class="panel-head" style="border-color:#d7f1ec">
                  <h3 style="color:var(--teal-700)">${icon("scan-line")} Vérifier un code patient</h3>
                </div>
                <div class="panel-body">
                  <div class="flex items-center gap-12 mb-16" style="display:flex;gap:12px">
                    <span class="verify-badge">${icon("key-round")}</span>
                    <p style="font-size:12px;color:var(--teal-700);line-height:1.5">Saisissez le code figurant sur la fiche du patient.</p>
                  </div>
                  <div class="field"><input id="quickVerifyInput" placeholder="PC-XXXX-XXXX" style="text-transform:uppercase;font-weight:700;letter-spacing:.08em;text-align:center;font-size:15px"></div>
                  <button class="btn btn-teal btn-block mt-16" data-verify-code>${icon("scan-line")} Vérifier le code</button>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("bell")} Rappels du jour</h3></div>
                <div class="panel-body" style="display:grid;gap:8px">
                  <button class="btn btn-outline btn-block" data-send-reminders>${icon("send")} Envoyer les rappels du jour</button>
                  <p class="field-hint">${icon("info")} Simulation : aucune notification externe réelle n'est envoyée.</p>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("stethoscope")} Pédiatre associé</h3></div>
                <div class="panel-body">
                  ${doc ? `<div style="display:flex;gap:12px;align-items:center">${PC.ui.avatar(doc, "avatar--lg", doc.photo)}<div><b style="font-size:14px">Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)}</b><small style="display:block;font-size:11.5px;color:var(--muted)">${U.esc(doc.specialty)}</small><small style="display:block;font-size:11.5px;color:var(--muted)">${U.esc(doc.phone)}</small></div></div>
                    <a class="btn btn-outline btn-block mt-16" href="doctor.html?id=${doc.id}">${icon("external-link")} Voir la fiche publique</a>` : `<p class="field-hint">Aucun pédiatre associé à ce compte.</p>`}
                </div>
              </div>
            </div>
          </div>`;
      }
    },

    planning: {
      title: "Planning général",
      subtitle: "Agenda du cabinet",
      render: () => `
        <div class="view-head">
          <div><h2>Planning du cabinet</h2><p>Cliquez sur un jour pour voir le détail des rendez-vous.</p></div>
          <div class="view-head-actions"><button class="btn btn-primary" data-new-patient-rdv>${icon("calendar-plus")} Ajouter un rendez-vous</button></div>
        </div>
        <div class="panel"><div class="panel-body" id="secretaryCalendar">${calendarGrid()}</div></div>`,
      mount: () => {
        const rerender = () => {
          const mount = document.getElementById("secretaryCalendar");
          if (!mount) return;
          mount.innerHTML = calendarGrid();
          PC.icons();
          bindCal();
        };
        const bindCal = () => {
          const prev = document.querySelector("[data-cal-prev]");
          const next = document.querySelector("[data-cal-next]");
          const today = document.querySelector("[data-cal-today]");
          if (prev) prev.onclick = () => { calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() - 1, 1); rerender(); };
          if (next) next.onclick = () => { calendarDate = new Date(calendarDate.getFullYear(), calendarDate.getMonth() + 1, 1); rerender(); };
          if (today) today.onclick = () => { calendarDate = new Date(); rerender(); };
          PC.util.$$("[data-cal-day]").forEach((cell) => {
            cell.onclick = () => {
              const date = cell.getAttribute("data-cal-day");
              const list = PC.appointments.forDoctorOnDate(user.pediatreId, date);
              PC.ui.open({
                title: `${U.weekday(date)} ${U.formatDate(date)}`,
                subtitle: list.length ? `${list.length} rendez-vous` : "Aucun rendez-vous",
                body: list.length ? `<div class="appt-list" style="padding:0">${list.map(appointmentRow).join("")}</div>` : PC.ui.emptyState({ icon: "calendar-check", title: "Journée libre", text: "Aucun rendez-vous pour cette date." }),
                foot: `<button class="btn btn-outline" data-modal-close>Fermer</button><button class="btn btn-primary" data-add-on="${date}">${icon("plus")} Ajouter un rendez-vous ce jour</button>`,
                onMount: (dialog) => {
                  const btn = dialog.querySelector("[data-add-on]");
                  if (btn) btn.addEventListener("click", () => { dialog.__api.close(); PC.secretaryDashboard.manualAppointment(date); });
                }
              });
            };
          });
        };
        bindCal();
        const btn = document.querySelector("[data-new-patient-rdv]");
        if (btn) btn.onclick = () => PC.secretaryDashboard.manualAppointment();
      }
    },

    patients: {
      title: "Patients du jour",
      subtitle: "Contrôle des arrivées et des codes",
      render: () => {
        const today = todaySorted();
        return `
          <div class="view-head">
            <div><h2>Liste des patients du jour</h2><p>${U.weekday(new Date())} ${U.formatDate(new Date())} · ${today.length} patient(s) attendu(s).</p></div>
            <div class="view-head-actions"><button class="btn btn-outline" data-print-list>${icon("printer")} Imprimer</button></div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>${icon("users-round")} Patients</h3><span class="badge badge--teal">${today.filter((a) => a.status === "confirmed").length} confirmé(s)</span></div>
            ${today.length ? `<div class="patient-today-list">${today.map((a) => `
              <div class="patient-today ${a.status === "completed" ? "is-done" : ""}">
                <span class="pt-time">${a.heure}</span>
                <div class="pt-main">
                  <b>${U.esc(a.childName)}</b>
                  <small>${U.esc(a.parentName)} · ${U.esc(a.phone || "—")} · ${U.esc(a.motif)}</small>
                </div>
                <span class="pt-code">${U.esc(a.code)}</span>
                <div class="flex gap-8" style="display:flex;gap:6px">
                  <button class="btn btn-outline btn-xs" data-appt-detail="${a.id}">${icon("eye")}</button>
                  ${a.status !== "completed" && a.status !== "cancelled" ? `<button class="btn btn-teal btn-xs" data-appt-complete="${a.id}">${icon("check-check")} Arrivé</button>` : ""}
                </div>
              </div>`).join("")}</div>` : PC.ui.emptyState({ icon: "users-round", title: "Aucun patient aujourd'hui", text: "La liste se remplira dès qu'un rendez-vous sera programmé pour aujourd'hui." })}
          </div>
          <div class="panel mt-24">
            <div class="panel-head"><h3>${icon("search")} Rechercher un patient (toutes dates)</h3></div>
            <div class="panel-body">
              <label class="search-field" style="max-width:420px"><i data-lucide="search"></i><input type="search" id="patientLookup" placeholder="Nom de l'enfant, parent, téléphone ou code…"></label>
              <div id="patientLookupResults" class="mt-16"></div>
            </div>
          </div>`;
      },
      mount: () => {
        const input = document.getElementById("patientLookup");
        const results = document.getElementById("patientLookupResults");
        if (!input || !results) return;
        const renderResults = () => {
          const q = U.normalize(input.value);
          if (!q) { results.innerHTML = `<p class="field-hint">Saisissez un nom, un téléphone ou un code de vérification (ex. PC-DEMO-4K7M).</p>`; return; }
          const list = PC.appointments.search({ query: q, doctorId: user.pediatreId });
          results.innerHTML = list.length ? list.slice(0, 8).map((a) => `<div class="appt-card" style="margin-bottom:9px">
              <div class="appt-date"><small>${U.weekdayShort(a.date)}</small><b>${U.parseISO(a.date).getDate()}</b><span>${U.MONTHS_SHORT[U.parseISO(a.date).getMonth()]}</span></div>
              <div class="appt-main">
                <h4>${U.esc(a.childName)} ${PC.ui.statusBadge(a.status)}</h4>
                <div class="appt-meta"><span>${icon("clock")} ${a.heure}</span><span>${icon("user-round")} ${U.esc(a.parentName)}</span><span class="appt-code">${icon("key-round")} ${U.esc(a.code)}</span></div>
              </div>
              <div class="appt-actions"><button class="btn btn-outline btn-sm" data-appt-detail="${a.id}">${icon("eye")} Détails</button></div>
            </div>`).join("") : `<p class="field-hint">Aucun patient trouvé pour « ${U.esc(input.value)} ».</p>`;
          PC.icons();
        };
        renderResults();
        input.addEventListener("input", U.debounce(renderResults, 150));
        const printBtn = document.querySelector("[data-print-list]");
        if (printBtn) printBtn.onclick = () => {
          window.print();
          PC.ui.toast("Impression de la liste des patients du jour (démonstration).", "info");
        };
      }
    },

    verify: {
      title: "Vérification des codes",
      subtitle: "Contrôle des rendez-vous au cabinet",
      render: () => `
        <div class="view-head"><div><h2>Vérifier un code de rendez-vous</h2><p>Saisissez le code figurant sur la fiche PDF ou communiqué par le parent.</p></div></div>
        <div class="dash-grid dash-grid--1-1">
          <div class="panel">
            <div class="panel-head"><h3>${icon("scan-line")} Code de vérification</h3></div>
            <div class="panel-body">
              <div class="code-inputs" id="codeInputs">
                ${Array.from({ length: 4 }, (_, i) => `<input type="text" maxlength="1" data-code-index="${i}" aria-label="Caractère ${i + 1}">`).join("")}
              </div>
              <div class="field"><label for="fullCode">Ou saisir le code complet</label><input id="fullCode" placeholder="PC-XXXX-XXXX" style="text-transform:uppercase;font-weight:700;letter-spacing:.08em;text-align:center"></div>
              <button class="btn btn-primary btn-block mt-16" data-verify-code>${icon("shield-check")} Vérifier</button>
              <div id="verifyOutput" class="verify-result"></div>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>${icon("calendar-check")} Rendez-vous du jour</h3></div>
            <div class="notif-list">
              ${todaySorted().map((a) => `<div class="notif-item">
                <span class="notif-ic teal">${icon("clock")}</span>
                <div class="notif-body"><b>${a.heure} · ${U.esc(a.childName)}</b><p>${U.esc(a.parentName)} · ${U.esc(a.code)}</p><small>${U.esc(a.motif)}</small></div>
                ${PC.ui.statusBadge(a.status)}
              </div>`).join("") || `<p class="field-hint" style="padding:16px">Aucun rendez-vous aujourd'hui.</p>`}
            </div>
          </div>
        </div>`,
      mount: () => {
        const inputs = PC.util.$$("[data-code-index]");
        inputs.forEach((input, index) => {
          input.addEventListener("input", () => { if (input.value && index < inputs.length - 1) inputs[index + 1].focus(); });
          input.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !input.value && index > 0) inputs[index - 1].focus(); });
        });
        const full = document.getElementById("fullCode");
        if (full && !full.value) full.placeholder = "PC-XXXX-XXXX";
      }
    },

    statistics: {
      title: "Statistiques",
      subtitle: "Indicateurs d'activité du cabinet",
      render: () => {
        const stats = PC.appointments.stats(user.pediatreId);
        const doc = cabinetDoctor();
        const byMonth = {};
        appointments().forEach((a) => {
          const key = a.date.slice(0, 7);
          byMonth[key] = (byMonth[key] || 0) + 1;
        });
        const months = Object.keys(byMonth).sort().slice(-6);
        const max = Math.max(...months.map((m) => byMonth[m]), 1);
        const rating = PC.EvaluationService.summary(user.pediatreId);
        const total = stats.total || 1;
        return `
          <div class="view-head"><div><h2>Indicateurs du cabinet</h2><p>${doc ? `Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)}` : ""} · données de démonstration</p></div></div>
          <div class="kpi-grid">
            ${kpi("Rendez-vous total", stats.total, "calendar-days")}
            ${kpi("Terminés", stats.completed, "check-check", "teal", "Consultations réalisées")}
            ${kpi("Annulés", stats.cancelled, "calendar-x", "rose", `${Math.round((stats.cancelled / total) * 100)}% du total`)}
            ${kpi("Revenus (démo)", U.money(stats.revenue), "wallet", "amber", "Sur consultations terminées")}
          </div>
          <div class="dash-grid dash-grid--2-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("chart-column")} Rendez-vous par mois</h3></div>
              <div class="panel-body">
                <div class="bar-chart">
                  ${months.map((m) => {
                    const [y, mo] = m.split("-");
                    return `<div class="bar-row"><span>${U.MONTHS_SHORT[Number(mo) - 1]} ${y.slice(2)}</span><div class="bar-track"><div class="bar-fill teal" style="width:${Math.round((byMonth[m] / max) * 100)}%"></div></div><b>${byMonth[m]}</b></div>`;
                  }).join("")}
                </div>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("pie-chart")} Statuts des rendez-vous</h3></div>
                <div class="panel-body">
                  <div class="donut-wrap" style="flex-direction:column;align-items:stretch">
                    <div style="display:flex;gap:20px;align-items:center">
                      ${(() => {
                        const colors = { confirmed: "#14b8a6", pending: "#f59e0b", completed: "#2563eb", cancelled: "#e11d48" };
                        let acc = 0;
                        const stops = ["confirmed", "pending", "completed", "cancelled"].map((s) => {
                          const start = acc;
                          acc += (stats[s === "confirmed" ? "confirmed" : s === "pending" ? "pending" : s === "completed" ? "completed" : "cancelled"] / total) * 100;
                          return `${colors[s]} ${start}% ${acc}%`;
                        });
                        return `<div class="donut" style="background:conic-gradient(${stops.join(",")})"><div class="donut-center"><b>${stats.total}</b><small>total</small></div></div>`;
                      })()}
                      <div class="donut-legend" style="flex:1">
                        <span><i style="background:#2563eb"></i>Terminés<b>${stats.completed}</b></span>
                        <span><i style="background:#14b8a6"></i>Confirmés<b>${stats.confirmed}</b></span>
                        <span><i style="background:#f59e0b"></i>En attente<b>${stats.pending}</b></span>
                        <span><i style="background:#e11d48"></i>Annulés<b>${stats.cancelled}</b></span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("star")} Réputation du cabinet</h3></div>
                <div class="panel-body"><div style="display:flex;align-items:center;gap:12px"><span style="font-family:var(--font-display);font-size:34px;font-weight:800;letter-spacing:-.03em;color:var(--navy)">${rating.average ? rating.average.toFixed(1) : "—"}</span><div>${PC.ui.ratingStars(rating.average, rating.count)}</div></div></div>
              </div>
            </div>
          </div>`;
      }
    },

    reminders: {
      title: "Rappels & notifications",
      subtitle: "Communication simulée avec les parents",
      render: () => {
        const upcoming = appointments().filter((a) => a.date >= U.todayISO() && ["pending", "confirmed"].includes(a.status))
          .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));
        return `
          <div class="view-head">
            <div><h2>Rappels aux parents</h2><p>Envoyez une notification interne de rappel (simulation, aucun SMS réel).</p></div>
            <div class="view-head-actions"><button class="btn btn-primary" data-send-reminders>${icon("send")} Envoyer les rappels du jour</button></div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>${icon("bell")} Rendez-vous à venir</h3><span class="badge badge--blue">${upcoming.length}</span></div>
            <div class="table-wrap" style="border:0">
              <table class="data-table">
                <thead><tr><th>Patient</th><th>Parent</th><th>Date</th><th>Heure</th><th>Statut</th><th>Rappel</th></tr></thead>
                <tbody>
                  ${upcoming.map((a) => `<tr>
                    <td><b>${U.esc(a.childName)}</b></td>
                    <td>${U.esc(a.parentName)}<br><small style="color:var(--muted)">${U.esc(a.phone || "—")}</small></td>
                    <td>${U.formatDate(a.date)}</td>
                    <td>${a.heure}</td>
                    <td>${PC.ui.statusBadge(a.status)}</td>
                    <td><button class="btn btn-soft btn-xs" data-remind="${a.id}">${icon("send")} Rappeler</button></td>
                  </tr>`).join("") || `<tr><td colspan="6" style="text-align:center;padding:26px;color:var(--muted)">Aucun rendez-vous à venir.</td></tr>`}
                </tbody>
              </table>
            </div>
          </div>
          <div class="notice-bar mt-24">${icon("info")} <span>Les notifications sont enregistrées dans l'espace parent (simulation). Aucun SMS ou e-mail réel n'est envoyé.</span></div>`;
      },
      mount: () => {
        document.querySelectorAll("[data-remind]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const a = PC.appointments.find(btn.getAttribute("data-remind"));
            if (!a) return;
            if (a.parentId) {
              PC.Notifications.push(a.parentId, {
                type: "reminder", title: "Rappel de rendez-vous",
                message: `Rappel : ${a.childName} a rendez-vous le ${U.formatDate(a.date)} à ${a.heure} avec ${a.docteurName}. Code : ${a.code}.`
              });
            }
            PC.ui.toast(`Rappel envoyé pour ${a.childName} (${U.formatDate(a.date)} à ${a.heure}).`, "success");
          });
        });
      }
    },

    profile: {
      title: "Mon profil",
      subtitle: "Informations du compte secrétaire",
      render: () => `
        <div class="dash-grid dash-grid--1-1">
          <div class="panel">
            <div class="panel-head"><h3>${icon("clipboard-list")} Mes informations</h3></div>
            <div class="panel-body">
              <form id="secProfileForm" class="form-grid" novalidate>
                <div class="field"><label for="spFirst">Prénom</label><input id="spFirst" name="firstName" value="${U.esc(user.firstName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field"><label for="spLast">Nom</label><input id="spLast" name="lastName" value="${U.esc(user.lastName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field field--full"><label>Adresse e-mail</label><input value="${U.esc(user.email)}" disabled></div>
                <div class="field"><label for="spPhone">Téléphone</label><input id="spPhone" name="phone" value="${U.esc(user.phone)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                <div class="field"><label for="spAddress">Adresse</label><input id="spAddress" name="address" value="${U.esc(user.address)}"></div>
                <div class="field field--full"><button class="btn btn-primary" type="submit">${icon("save")} Enregistrer</button></div>
              </form>
            </div>
          </div>
          <div class="panel">
            <div class="panel-head"><h3>${icon("stethoscope")} Cabinet associé</h3></div>
            <div class="panel-body">
              ${(() => {
                const doc = cabinetDoctor();
                return doc ? `<div style="display:flex;gap:12px;align-items:center">${PC.ui.avatar(doc, "avatar--lg", doc.photo)}<div><b>Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)}</b><small style="display:block;color:var(--muted);font-size:12px">${U.esc(doc.specialty)}</small><small style="display:block;color:var(--muted);font-size:12px">${U.esc(doc.clinic)}</small><small style="display:block;color:var(--muted);font-size:12px">${U.esc(doc.phone)}</small></div></div>` : `<p class="field-hint">Aucun pédiatre associé.</p>`;
              })()}
              <hr class="divider">
              <p class="field-hint">${icon("info")} L'association au pédiatre est définie lors de la création du compte secrétaire.</p>
            </div>
          </div>
        </div>`,
      mount: () => {
        const form = document.getElementById("secProfileForm");
        if (!form) return;
        form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const res = PC.ui.validate(form, [
            { name: "firstName", required: true }, { name: "lastName", required: true },
            { name: "phone", required: true, checks: [PC.ui.rules.phone] }
          ]);
          if (!res.ok) return;
          const saved = await PC.remote.updateProfile({ firstName: res.values.firstName, lastName: res.values.lastName, phone: res.values.phone, address: res.values.address });
          if (!saved.ok) { PC.ui.toast(saved.error, "error"); return; }
          user = PC.auth.current();
          PC.ui.toast("Profil mis à jour.", "success");
        });
      }
    },

    notifications: {
      title: "Notifications",
      subtitle: "Alertes du secrétariat",
      render: () => `
        <div class="view-head"><div><h2>Notifications</h2><p>Alertes internes de démonstration.</p></div>
          <button class="btn btn-outline" data-read-all>${icon("check-check")} Tout marquer comme lu</button></div>
        <div class="panel"><div class="notif-list">
          ${PC.Notifications.forUser(user.id).map((n) => `<div class="notif-item ${n.read ? "" : "is-unread"}">
            <span class="notif-ic ${n.type === "warning" ? "amber" : n.type === "appointment" ? "teal" : ""}">${icon(n.type === "warning" ? "triangle-alert" : n.type === "appointment" ? "calendar-check" : "info")}</span>
            <div class="notif-body"><b>${U.esc(n.title)}</b><p>${U.esc(n.message)}</p><small>${U.relative(n.createdAt)}</small></div>
          </div>`).join("") || PC.ui.emptyState({ icon: "bell-off", title: "Aucune notification", text: "Les nouvelles réservations apparaîtront ici." })}
        </div></div>`
    }
  };

  /* --------------------------- Actions --------------------------- */
  function manualAppointment(presetDate) {
    const doctors = PC.pediatricians.publicList();
    const doc = cabinetDoctor();
    const days = PC.planning.upcomingDays(user.pediatreId, 14);
    const dateOptions = days.map((d) => `<option value="${d.date}" ${presetDate === d.date ? "selected" : ""}>${d.weekday} ${d.dayNumber} ${d.monthShort} — ${d.open.length} libre(s)</option>`).join("");
    PC.ui.open({
      title: "Ajouter un rendez-vous au cabinet",
      subtitle: "Réservation manuelle par le secrétariat (démonstration)",
      size: "md",
      body: `<form id="manualApptForm" class="form-grid" novalidate>
        <div class="field field--full"><label for="maChild">Nom complet de l'enfant <span class="req">*</span></label><input id="maChild" name="childName" placeholder="Prénom et nom"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="maParent">Nom du parent <span class="req">*</span></label><input id="maParent" name="parentName" placeholder="Parent"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="maPhone">Téléphone <span class="req">*</span></label><input id="maPhone" name="phone" type="tel" placeholder="05xx xx xx xx"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field"><label for="maDate">Date <span class="req">*</span></label><select id="maDate" name="date">${dateOptions}</select></div>
        <div class="field"><label for="maTime">Heure <span class="req">*</span></label>
          <select id="maTime" name="time"></select><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
        <div class="field field--full"><label for="maMotif">Motif</label><input id="maMotif" name="motif" value="Consultation" placeholder="Motif"></div>
      </form>`,
      foot: `<button class="btn btn-outline" data-modal-close>Annuler</button><button class="btn btn-primary" id="maSave">${icon("calendar-plus")} Enregistrer le rendez-vous</button>`,
      onMount: (dialog) => {
        const form = dialog.querySelector("#manualApptForm");
        const dateSelect = form.elements.date;
        const timeSelect = form.elements.time;
        const fillTimes = () => {
          const open = PC.planning.openSlots(user.pediatreId, dateSelect.value);
          timeSelect.innerHTML = open.length ? open.map((s) => `<option>${s.heure}</option>`).join("") : `<option value="">Aucun créneau libre</option>`;
        };
        fillTimes();
        dateSelect.addEventListener("change", fillTimes);
        dialog.querySelector("#maSave").addEventListener("click", async () => {
          const res = PC.ui.validate(form, [
            { name: "childName", required: true }, { name: "parentName", required: true },
            { name: "phone", required: true, checks: [PC.ui.rules.phone] },
            { name: "date", required: true }, { name: "time", required: true }
          ]);
          if (!res.ok) return;
          const created = await PC.remote.book({
            pediatreId: user.pediatreId, date: res.values.date, heure: res.values.time,
            childName: res.values.childName, parentName: res.values.parentName,
            phone: res.values.phone, motif: res.values.motif || "Consultation"
          });
          if (!created.ok) { PC.ui.toast(created.error, "error", "Créneau indisponible"); return; }
          PC.ui.toast("Rendez-vous créé et confirmé.", "success");
          dialog.__api.close();
          shell.route(shell.currentView);
        });
        PC.icons();
      }
    });
  }

  /** Nettoie un code saisi : majuscules, sans espaces, un seul préfixe « PC- ». */
  function normalizeCode(value) {
    let code = String(value || "").toUpperCase().replace(/\s+/g, "");
    if (!code || code === "PC-" || code === "PC") return "";
    code = code.replace(/^PC-+/, "");          /* enlève un éventuel préfixe existant */
    return `PC-${code}`;
  }

  function verifyCode(code) {
    const clean = String(code || "").trim().toUpperCase();
    const output = document.getElementById("verifyOutput");
    const result = PC.appointments.verifyCode(clean);
    const render = () => {
      if (!output) return;
      if (!result.ok) {
        output.innerHTML = `<div class="form-alert form-alert--error show">${icon("circle-x")}<span>${U.esc(result.error)}</span></div>`;
      } else {
        const a = result.appointment;
        const isCabinet = a.pediatreId === user.pediatreId;
        output.innerHTML = `<div class="form-alert form-alert--success show">${icon("circle-check-big")}<span>Code valide · ${U.esc(result.doctor ? `Dr. ${result.doctor.firstName} ${result.doctor.lastName}` : "")}</span></div>
          <div class="recap-grid" style="grid-template-columns:1fr 1fr">
            <div class="recap-item"><small>Patient</small><b>${U.esc(a.childName)}</b></div>
            <div class="recap-item"><small>Parent</small><b>${U.esc(a.parentName)}</b></div>
            <div class="recap-item"><small>Date</small><b>${U.formatDate(a.date)}</b></div>
            <div class="recap-item"><small>Heure</small><b>${a.heure}</b></div>
            <div class="recap-item"><small>Téléphone</small><b>${U.esc(a.phone || "—")}</b></div>
            <div class="recap-item"><small>Statut</small><b>${PC.config.statusLabels[a.status]}</b></div>
          </div>
          ${isCabinet ? "" : `<div class="notice-bar mt-16">${icon("info")} Ce rendez-vous concerne un autre cabinet.</div>`}
          <div class="success-actions" style="justify-content:flex-start;margin-top:16px">
            ${a.status === "pending" ? `<button class="btn btn-primary btn-sm" data-appt-confirm="${a.id}">${icon("check")} Confirmer</button>` : ""}
            ${a.status === "confirmed" ? `<button class="btn btn-teal btn-sm" data-appt-complete="${a.id}">${icon("check-check")} Marquer comme arrivé</button>` : ""}
          </div>`;
        PC.icons();
      }
    };
    render();
    if (!output) {
      PC.ui.toast(result.ok ? `Code valide : ${result.appointment.childName} — ${U.formatDate(result.appointment.date)} à ${result.appointment.heure}.` : result.error, result.ok ? "success" : "error", "Vérification");
    }
    return result;
  }

  async function sendReminders() {
    const list = appointments().filter((a) => a.date === U.todayISO() && ["pending", "confirmed"].includes(a.status) && a.parentId);
    if (!list.length) { PC.ui.toast("Aucun rendez-vous aujourd'hui à rappeler.", "info"); return; }
    const ok = await PC.ui.confirm({
      title: "Envoyer les rappels du jour ?",
      message: `Une notification de rappel sera ajoutée à l'espace de <b>${list.length} parent(s)</b> (simulation, aucun SMS réel).`,
      confirmLabel: "Envoyer les rappels", icon: "send"
    });
    if (!ok) return;
    list.forEach((a) => {
      PC.Notifications.push(a.parentId, {
        type: "reminder", title: "Rappel de rendez-vous",
        message: `Rappel : ${a.childName} a rendez-vous aujourd'hui à ${a.heure} avec ${a.docteurName}. Code : ${a.code}.`
      });
    });
    PC.ui.toast(`${list.length} rappel(s) envoyé(s) aux parents (démonstration).`, "success");
  }

  function apptDetail(id) {
    const a = PC.appointments.find(id);
    if (!a) return;
    const child = PC.Children.find(a.enfantId);
    PC.ui.open({
      title: `Rendez-vous · ${U.esc(a.childName)}`,
      subtitle: `${U.formatDate(a.date)} à ${a.heure}`,
      body: `<div class="flex items-center justify-between mb-16" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <span class="appt-code" style="font-size:14px;padding:7px 12px">${icon("key-round")} ${U.esc(a.code)}</span>
          ${PC.ui.statusBadge(a.status)}
        </div>
        <div class="recap-grid">
          <div class="recap-item"><small>Enfant</small><b>${U.esc(a.childName)}</b></div>
          <div class="recap-item"><small>Parent</small><b>${U.esc(a.parentName)}</b></div>
          <div class="recap-item"><small>Téléphone</small><b>${U.esc(a.phone || "—")}</b></div>
          <div class="recap-item"><small>Motif</small><b>${U.esc(a.motif)}</b></div>
          <div class="recap-item"><small>Pédiatre</small><b>${U.esc(a.docteurName)}</b></div>
          <div class="recap-item"><small>Tarif</small><b>${U.money(a.fee)}</b></div>
          ${child ? `<div class="recap-item"><small>Âge</small><b>${U.ageFromBirth(child.birthDate)}</b></div><div class="recap-item"><small>Groupe sanguin</small><b>${U.esc(child.bloodType)}</b></div>` : ""}
        </div>`,
      foot: `<button class="btn btn-ghost" data-modal-close>Fermer</button>
        <button class="btn btn-outline" data-copy="${U.esc(a.code)}">${icon("copy")} Copier le code</button>
        ${a.status === "pending" ? `<button class="btn btn-primary" data-appt-confirm="${a.id}">${icon("check")} Confirmer</button>` : ""}
        ${["pending", "confirmed"].includes(a.status) ? `<button class="btn btn-danger" data-appt-cancel="${a.id}">${icon("x")} Annuler</button>` : ""}`
    });
  }

  async function cancel(id) {
    const a = PC.appointments.find(id);
    if (!a) return;
    const ok = await PC.ui.confirm({
      title: "Annuler ce rendez-vous ?",
      message: `Le rendez-vous de <b>${U.esc(a.childName)}</b> le ${U.formatDate(a.date)} à ${a.heure} sera annulé.`,
      confirmLabel: "Annuler le rendez-vous", tone: "danger", icon: "calendar-x"
    });
    if (!ok) return;
    const res = await PC.remote.cancel(id, { by: "secrétaire", reason: "Annulation par le secrétariat" });
    if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
    PC.ui.toast("Rendez-vous annulé et créneau libéré.", "success");
    shell.route(shell.currentView);
  }

  function bindDelegation() {
    document.addEventListener("click", (e) => {
      const get = (attr) => e.target.closest(`[${attr}]`);
      const go = e.target.closest("[data-go]");
      if (go) { shell.goTo(go.getAttribute("data-go")); return; }
      const detail = get("data-appt-detail");
      if (detail) { apptDetail(detail.getAttribute("data-appt-detail")); return; }
      const confirmBtn = get("data-appt-confirm");
      if (confirmBtn) {
        PC.remote.confirm(confirmBtn.getAttribute("data-appt-confirm")).then((res) => {
          if (res.ok) { PC.ui.toast("Rendez-vous confirmé.", "success"); shell.route(shell.currentView); }
          else PC.ui.toast(res.error, "error");
        });
        return;
      }
      const complete = get("data-appt-complete");
      if (complete) {
        PC.remote.complete(complete.getAttribute("data-appt-complete")).then((res) => {
          if (res.ok) { PC.ui.toast("Patient marqué comme arrivé / consultation terminée.", "success"); shell.route(shell.currentView); }
          else PC.ui.toast(res.error, "error");
        });
        return;
      }
      const cancelBtn = get("data-appt-cancel");
      if (cancelBtn) { cancel(cancelBtn.getAttribute("data-appt-cancel")); return; }
      if (e.target.closest("[data-new-patient-rdv]")) { manualAppointment(); return; }
      if (e.target.closest("[data-send-reminders]")) { sendReminders(); return; }
      const verifyBtn = e.target.closest("[data-verify-code]");
      if (verifyBtn) {
        const full = document.getElementById("fullCode");
        const inputs = PC.util.$$("[data-code-index]");
        const typed = inputs.map((i) => i.value).join("");
        const rawTyped = full && full.value.trim() ? full.value : typed;
        const code = normalizeCode(rawTyped);
        if (!code) { PC.ui.toast("Saisissez un code de vérification.", "error"); return; }
        verifyCode(code);
        return;
      }
    });
  }

  function init() {
    const account = PC.shell.requireRole("secretaire");
    if (!account) return;
    user = account;
    bindDelegation();
    shell = PC.shell.mount({
      user,
      defaultView: "accueil",
      nav: [
        { id: "accueil", label: "Tableau de bord", icon: "layout-dashboard" },
        { id: "planning", label: "Planning général", icon: "calendar-days" },
        { id: "patients", label: "Patients du jour", icon: "users-round" },
        { id: "verify", label: "Vérifier un code", icon: "scan-line" },
        { id: "reminders", label: "Rappels", icon: "bell" },
        { id: "statistics", label: "Statistiques", icon: "chart-column" },
        { id: "profile", label: "Mon profil", icon: "user-round" }
      ],
      views,
      onChange: () => {
        /* le re-rendu et le montage de la vue sont gérés par PC.shell.refreshView */
        PC.icons();
      }
    });
  }

  return { init, verifyCode };
})();

document.addEventListener("DOMContentLoaded", () => PC.secretaryDashboard.init());
