/* ==========================================================================
   PediCare — pediatrician.js
   Espace pédiatre : synthèse, planning, gestion des créneaux, rendez-vous,
   patients, évaluations, profil professionnel et notifications.
   ========================================================================== */
PC.pediatricianDashboard = (() => {
  const U = PC.util;
  const icon = PC.icon;
  let user = null;
  let shell = null;
  let calMonth = new Date();

  const doctor = () => PC.pediatricians.find(user.id) || user;
  const appointments = () => PC.appointments.forDoctor(user.id)
    .sort((a, b) => (b.date + b.heure).localeCompare(a.date + a.heure));

  const todayList = () => PC.appointments.forDoctorOnDate(user.id, U.todayISO());
  const upcoming = () => appointments().filter((a) => a.date > U.todayISO() || (a.date === U.todayISO() && a.heure >= new Date().toTimeString().slice(0, 5)))
    .filter((a) => ["pending", "confirmed"].includes(a.status))
    .sort((a, b) => (a.date + a.heure).localeCompare(b.date + b.heure));

  const kpi = (label, value, ic, tone = "", foot = "") => `
    <div class="kpi-card">
      <div class="kpi-top"><span class="kpi-label">${label}</span><span class="kpi-icon ${tone}">${icon(ic)}</span></div>
      <div class="kpi-value">${value}</div>
      <div class="kpi-foot">${foot}</div>
    </div>`;

  const apptRow = (a, { actions = true } = {}) => {
    const child = PC.Children.find(a.enfantId);
    return `<div class="appt-card ${a.status === "cancelled" ? "is-cancelled" : ""}">
      <div class="appt-date"><small>${U.weekdayShort(a.date)}</small><b>${U.parseISO(a.date).getDate()}</b><span>${U.MONTHS_SHORT[U.parseISO(a.date).getMonth()]}</span></div>
      <div class="appt-main">
        <h4>${U.esc(a.childName)} ${PC.ui.statusBadge(a.status)}</h4>
        <div class="appt-meta">
          <span>${icon("clock")} ${U.esc(a.heure)}</span>
          <span>${icon("user-round")} ${U.esc(a.parentName)}</span>
          <span>${icon("phone")} ${U.esc(a.phone || "—")}</span>
          <span>${icon("clipboard-list")} ${U.esc(a.motif)}</span>
          ${child ? `<span>${icon("baby")} ${U.ageFromBirth(child.birthDate)}</span>` : ""}
        </div>
      </div>
      ${actions ? `<div class="appt-actions">
        <button class="btn btn-outline btn-sm" data-appt-detail="${a.id}">${icon("eye")} Détails</button>
        ${a.status === "pending" ? `<button class="btn btn-primary btn-sm" data-appt-confirm="${a.id}">${icon("check")} Confirmer</button>` : ""}
        ${a.status === "confirmed" && a.date <= U.todayISO() ? `<button class="btn btn-teal btn-sm" data-appt-complete="${a.id}">${icon("check-check")} Terminer</button>` : ""}
        ${["pending", "confirmed"].includes(a.status) ? `<button class="btn btn-danger btn-sm" data-appt-cancel="${a.id}">${icon("x")} Annuler</button>` : ""}
      </div>` : ""}
    </div>`;
  };

  const calendarView = () => {
    const year = calMonth.getFullYear();
    const month = calMonth.getMonth();
    const firstDay = new Date(year, month, 1);
    const startOffset = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();
    const cells = [];
    for (let i = startOffset - 1; i >= 0; i--) {
      cells.push({ day: prevMonthDays - i, muted: true, date: U.isoDate(new Date(year, month - 1, prevMonthDays - i)) });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({ day: d, muted: false, date: U.isoDate(new Date(year, month, d)) });
    }
    while (cells.length % 7 !== 0) {
      const d = cells.length - (startOffset + daysInMonth) + 1;
      cells.push({ day: d, muted: true, date: U.isoDate(new Date(year, month + 1, d)) });
    }
    const byDate = {};
    appointments().forEach((a) => {
      if (!byDate[a.date]) byDate[a.date] = [];
      byDate[a.date].push(a);
    });
    const todayStr = U.todayISO();
    return `
      <div class="cal-toolbar">
        <div class="cal-nav">
          <button class="icon-btn" data-cal-prev aria-label="Mois précédent">${icon("chevron-left")}</button>
          <div class="cal-title">${U.MONTHS[month]} ${year}</div>
          <button class="icon-btn" data-cal-next aria-label="Mois suivant">${icon("chevron-right")}</button>
          <button class="btn btn-soft btn-sm" data-cal-today>Aujourd'hui</button>
        </div>
        <div class="cal-legend">
          <span><i style="background:var(--blue-100)"></i> En attente</span>
          <span><i style="background:var(--teal-100)"></i> Confirmé</span>
          <span><i style="background:var(--blue-50)"></i> Terminé</span>
        </div>
      </div>
      <div class="cal-grid">
        ${PC.config.weekdaysShort.map((d) => `<div class="cal-dow">${d}</div>`).join("")}
        ${cells.map((c) => {
          const list = (byDate[c.date] || []).filter((a) => a.status !== "cancelled");
          return `<button class="cal-cell ${c.muted ? "is-muted" : ""} ${c.date === todayStr ? "is-today" : ""}" data-cal-day="${c.date}">
            <div class="cal-num">${c.day}${list.length ? '<span class="cal-dot"></span>' : ""}</div>
            ${list.slice(0, 2).map((a) => `<span class="cal-event ${a.status === "confirmed" ? "teal" : a.status === "completed" ? "violet" : "amber"}">${a.heure} ${U.esc(a.childName.split(" ")[0])}</span>`).join("")}
            ${list.length > 2 ? `<span class="cal-more">+${list.length - 2} autres</span>` : ""}
          </button>`;
        }).join("")}
      </div>`;
  };

  const slotManager = () => {
    const raw = PC.db.repositories.users.find(user.id);
    return (raw.schedules || []).map((s) => `
      <div class="slot-mgr-day ${s.open ? "" : "is-closed"}">
        <div class="slot-mgr-head">
          <div>
            <b>${PC.config.weekdays[s.day]}</b>
            <small style="display:block">${s.open ? (s.slots.length ? `${s.slots.length} créneau(x)` : "Aucun créneau") : "Fermé"}</small>
          </div>
          <button class="toggle ${s.open ? "is-on" : ""}" data-day-toggle="${s.day}" aria-label="Ouvrir / fermer ce jour" aria-pressed="${s.open}"></button>
        </div>
        <div class="slot-chips">
          ${s.slots.length ? s.slots.map((t) => `
            <span class="slot-chip">${t}<button data-slot-remove="${s.day}|${t}" aria-label="Supprimer ${t}">${icon("x")}</button></span>`).join("")
            : `<span class="slot-chip slot-chip--empty">Aucune heure</span>`}
        </div>
        ${s.open ? `<div class="slot-add-row">
          ${timeSelect(`data-slot-input="${s.day}" aria-label="Nouvelle heure"`, "09:00")}
          <button class="btn btn-soft btn-sm" data-slot-add="${s.day}">${icon("plus")}</button>
        </div>` : ""}
      </div>`).join("");
  };

  /** Heures de consultation proposées (07:00 → 20:00, pas de 30 min) — format 24 h garanti. */
  const TIME_OPTIONS = (() => {
    const out = [];
    for (let h = 7; h <= 20; h++) {
      out.push(`${String(h).padStart(2, "0")}:00`);
      if (h < 20) out.push(`${String(h).padStart(2, "0")}:30`);
    }
    return out;
  })();
  const timeSelect = (attrs, selected) => `<select ${attrs}>${TIME_OPTIONS.map((t) => `<option value="${t}" ${t === selected ? "selected" : ""}>${t}</option>`).join("")}</select>`;

  const views = {
    accueil: {
      title: "Tableau de bord",
      subtitle: "Synthèse de votre activité et de vos rendez-vous",
      render: () => {
        const stats = PC.appointments.stats(user.id);
        const rating = PC.EvaluationService.summary(user.id);
        const doc = doctor();
        const free = PC.planning.upcomingDays(user.id, 7).reduce((n, d) => n + d.open.length, 0);
        return `
          <div class="welcome-banner">
            <div class="wb-text">
              <small>${U.weekday(new Date())} ${U.formatDate(new Date())}</small>
              <h2>Bonjour Dr. ${U.esc(user.lastName)}, prêt pour vos consultations ?</h2>
              <p>${todayList().length ? `Vous avez <b>${todayList().length} rendez-vous</b> aujourd'hui. Le premier est à ${todayList().sort((a, b) => a.heure.localeCompare(b.heure))[0].heure}.` : "Aucun rendez-vous prévu aujourd'hui. Pensez à publier de nouvelles disponibilités."}</p>
              <div class="wb-meta">
                <span>${icon("stethoscope")} ${U.esc(doc.specialty)}</span>
                <span>${icon("star")} ${rating.average ? rating.average.toFixed(1) : "—"}/5 (${rating.count} avis)</span>
                <span>${icon("calendar-clock")} ${free} créneaux libres / 7 j</span>
              </div>
            </div>
            <div class="wb-illustration">${icon("stethoscope")}</div>
          </div>
          <div class="kpi-grid">
            ${kpi("Aujourd'hui", stats.today, "calendar-days", "", "Rendez-vous programmés")}
            ${kpi("En attente", appointments().filter((a) => a.status === "pending").length, "clock", "amber", "À confirmer")}
            ${kpi("Patients suivis", new Set(appointments().map((a) => a.childName)).size, "baby", "teal", "Patients distincts")}
            ${kpi("Note moyenne", `<span>${rating.average ? rating.average.toFixed(1) : "—"}</span><small>/5</small>`, "star", "violet", `${rating.count} évaluation(s)`)}
          </div>
          <div class="dash-grid dash-grid--2-1">
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("calendar-days")} Agenda du jour</h3><button class="btn btn-soft btn-sm" data-go="planning">Voir le planning</button></div>
                <div class="appt-list">
                  ${todayList().filter((a) => a.status !== "cancelled").length ? todayList().filter((a) => a.status !== "cancelled").sort((a, b) => a.heure.localeCompare(b.heure)).map((a) => apptRow(a)).join("") : PC.ui.emptyState({ icon: "calendar-check", title: "Aucun rendez-vous aujourd'hui", text: "Profitez-en pour mettre à jour vos disponibilités ou consulter vos évaluations." })}
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("calendar-clock")} Prochaines consultations</h3><button class="btn btn-soft btn-sm" data-go="appointments">Tout voir</button></div>
                <div class="appt-list">
                  ${upcoming().length ? upcoming().slice(0, 3).map((a) => apptRow(a)).join("") : `<p class="field-hint" style="padding:16px">Aucune consultation programmée.</p>`}
                </div>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("chart-column")} Activité (7 derniers jours)</h3></div>
                <div class="panel-body">
                  <div class="bar-chart">
                    ${(() => {
                      const days = Array.from({ length: 7 }, (_, i) => U.isoDate(U.addDays(new Date(), -(6 - i))));
                      const counts = days.map((d) => appointments().filter((a) => a.date === d && a.status !== "cancelled").length);
                      const max = Math.max(...counts, 1);
                      return days.map((d, i) => `<div class="bar-row"><span>${PC.config.weekdaysShort[U.parseISO(d).getDay()]} ${U.parseISO(d).getDate()}</span><div class="bar-track"><div class="bar-fill ${i === 6 ? "teal" : ""}" style="width:${Math.round((counts[i] / max) * 100)}%"></div></div><b>${counts[i]}</b></div>`).join("");
                    })()}
                  </div>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("star")} Derniers avis</h3><button class="btn-link" data-go="evaluations">Voir tout</button></div>
                <div class="notif-list">
                  ${PC.EvaluationService.forDoctor(user.id).slice(0, 2).map((e) => `
                    <div class="notif-item">
                      <span class="notif-ic amber">${icon("star")}</span>
                      <div class="notif-body"><b>${U.esc(e.parentName)} · ${e.note}/5</b><p>${U.esc((e.commentaire || "").slice(0, 90))}${(e.commentaire || "").length > 90 ? "…" : ""}</p><small>${U.relative(e.date)}</small></div>
                    </div>`).join("") || `<p class="field-hint" style="padding:16px">Aucune évaluation pour le moment.</p>`}
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("zap")} Actions rapides</h3></div>
                <div class="panel-body" style="display:grid;gap:8px">
                  <button class="btn btn-outline btn-block" data-go="slots">${icon("calendar-plus")} Gérer mes créneaux</button>
                  <button class="btn btn-outline btn-block" data-go="profile">${icon("pencil")} Modifier mon profil</button>
                  <button class="btn btn-outline btn-block" data-go="patients">${icon("users-round")} Liste des patients</button>
                </div>
              </div>
            </div>
          </div>`;
      }
    },

    planning: {
      title: "Mon planning",
      subtitle: "Calendrier mensuel de vos consultations",
      render: () => `
        <div class="view-head">
          <div><h2>Planning des consultations</h2><p>Cliquez sur une journée pour consulter le détail des rendez-vous.</p></div>
          <div class="view-head-actions">
            <button class="btn btn-outline" data-go="slots">${icon("settings")} Gérer les créneaux</button>
            <button class="btn btn-primary" data-go="appointments">${icon("calendar-days")} Liste des rendez-vous</button>
          </div>
        </div>
        <div class="panel"><div class="panel-body" id="calendarContainer">${calendarView()}</div></div>`,
      mount: () => {
        const rerender = () => { const c = document.getElementById("calendarContainer"); if (c) { c.innerHTML = calendarView(); PC.icons(); } };
        const prev = document.querySelector("[data-cal-prev]");
        const next = document.querySelector("[data-cal-next]");
        const today = document.querySelector("[data-cal-today]");
        if (prev) prev.onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() - 1, 1); rerender(); };
        if (next) next.onclick = () => { calMonth = new Date(calMonth.getFullYear(), calMonth.getMonth() + 1, 1); rerender(); };
        if (today) today.onclick = () => { calMonth = new Date(); rerender(); };
        PC.util.$$("[data-cal-day]").forEach((cell) => {
          cell.onclick = () => {
            const date = cell.getAttribute("data-cal-day");
            const list = PC.appointments.forDoctorOnDate(user.id, date);
            PC.ui.open({
              title: `${U.weekday(date)} ${U.formatDate(date)}`,
              subtitle: list.length ? `${list.length} rendez-vous programmé(s)` : "Aucun rendez-vous ce jour",
              body: list.length ? `<div class="appt-list" style="padding:0">${list.map((a) => apptRow(a)).join("")}</div>` : PC.ui.emptyState({ icon: "calendar-check", title: "Journée libre", text: "Aucun rendez-vous pour cette date." }),
              foot: `<button class="btn btn-outline" data-modal-close>Fermer</button><button class="btn btn-primary" data-go-slots>${icon("calendar-plus")} Ajouter un créneau</button>`,
              onMount: (dialog) => {
                const btn = dialog.querySelector("[data-go-slots]");
                if (btn) btn.addEventListener("click", () => { dialog.__api.close(); shell.goTo("slots"); });
              }
            });
          };
        });
      }
    },

    slots: {
      title: "Mes créneaux",
      subtitle: "Publiez et gérez vos disponibilités",
      render: () => {
        const days = PC.planning.upcomingDays(user.id, 7);
        const totalOpen = days.reduce((n, d) => n + d.open.length, 0);
        return `
          <div class="view-head">
            <div><h2>Gestion des disponibilités</h2><p>Définissez vos horaires récurrents : les créneaux des 21 prochains jours sont générés automatiquement.</p></div>
            <div class="view-head-actions">
              <button class="btn btn-outline" data-regen-slots>${icon("rotate-ccw")} Régénérer 21 jours</button>
            </div>
          </div>
          <div class="dash-grid dash-grid--1-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("settings")} Horaires récurrents</h3><span class="badge badge--blue">${totalOpen} libres / 7 j</span></div>
              <div class="panel-body"><div class="slot-mgr-grid" id="slotManagerGrid">${slotManager()}</div></div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("calendar-days")} Créneaux publiés</h3><span class="badge badge--teal">7 prochains jours</span></div>
                <div class="panel-body" style="display:grid;gap:12px">
                  ${days.map((d) => `
                    <div>
                      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:6px">
                        <b style="color:var(--navy)">${d.weekday} ${d.dayNumber} ${d.monthShort}</b>
                        <span style="color:var(--muted)">${d.open.length} libres · ${d.booked.length} réservés</span>
                      </div>
                      <div class="slot-chips">
                        ${d.open.length || d.booked.length ? d.open.map((s) => `<span class="slot-chip">${s.heure}</span>`).join("") + d.booked.map((s) => `<span class="slot-chip" style="background:var(--warn-bg);border-color:#f7e3b5;color:var(--warn)">${s.heure} · réservé</span>`).join("") : `<span class="slot-chip slot-chip--empty">Fermé</span>`}
                      </div>
                    </div>`).join("")}
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("plus")} Ajouter un créneau ponctuel</h3></div>
                <div class="panel-body">
                  <form id="oneOffSlotForm" class="form-grid">
                    <div class="field"><label for="oneOffDate">Date <span class="req">*</span></label><input id="oneOffDate" name="date" type="date" min="${U.todayISO()}" value="${U.todayISO()}"></div>
                    <div class="field"><label for="oneOffTime">Heure <span class="req">*</span></label>${timeSelect(`id="oneOffTime" name="time"`, "12:00")}</div>
                    <div class="field field--full"><button class="btn btn-primary btn-block" type="submit">${icon("plus")} Publier ce créneau</button></div>
                  </form>
                  <p class="field-hint mt-16">${icon("info")} Le créneau apparaîtra immédiatement dans la réservation des parents.</p>
                </div>
              </div>
            </div>
          </div>`;
      },
      mount: () => {
        const refresh = () => { shell.route(shell.currentView); };
        const grid = document.getElementById("slotManagerGrid");
        if (grid) {
          grid.addEventListener("click", (e) => {
            const toggle = e.target.closest("[data-day-toggle]");
            if (toggle) {
              const day = Number(toggle.getAttribute("data-day-toggle"));
              const raw = PC.db.repositories.users.find(user.id);
              const schedule = (raw.schedules || []).find((s) => s.day === day);
              if (!schedule) return;
              const wasOpen = schedule.open;
              PC.remote.updateScheduleDay(user.id, day, {
                isOpen: !wasOpen,
                slots: wasOpen ? [] : PC.planning.defaultTimesFor(user.id)
              }).then((res) => {
                if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
                PC.ui.toast(wasOpen ? `${PC.config.weekdays[day]} : journée fermée.` : `${PC.config.weekdays[day]} : journée ouverte.`, "success");
                refresh();
              });
              return;
            }
            const remove = e.target.closest("[data-slot-remove]");
            if (remove) {
              const [day, time] = remove.getAttribute("data-slot-remove").split("|");
              const raw = PC.db.repositories.users.find(user.id);
              const schedule = (raw.schedules || []).find((s) => s.day === Number(day));
              if (!schedule) return;
              const slots = (schedule.slots || []).filter((t) => t !== time);
              PC.remote.updateScheduleDay(user.id, Number(day), { isOpen: slots.length > 0 && schedule.open, slots }).then((res) => {
                if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
                PC.ui.toast(`Créneau ${time} retiré du ${PC.config.weekdays[Number(day)]}.`, "success");
                refresh();
              });
              return;
            }
            const add = e.target.closest("[data-slot-add]");
            if (add) {
              const day = Number(add.getAttribute("data-slot-add"));
              const input = grid.querySelector(`[data-slot-input="${day}"]`);
              const value = input ? input.value : "";
              if (!value) { PC.ui.toast("Choisissez une heure.", "error"); return; }
              const raw = PC.db.repositories.users.find(user.id);
              const schedule = (raw.schedules || []).find((s) => s.day === day);
              if (!schedule) return;
              if ((schedule.slots || []).includes(value)) { PC.ui.toast("Cette heure est déjà proposée ce jour.", "error"); return; }
              PC.remote.updateScheduleDay(user.id, day, {
                isOpen: true, slots: [...new Set([...(schedule.slots || []), value])].sort()
              }).then((res) => {
                if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
                PC.ui.toast(`Créneau ${value} ajouté au ${PC.config.weekdays[day]}.`, "success");
                refresh();
              });
            }
          });
        }
        const regen = document.querySelector("[data-regen-slots]");
        if (regen) regen.onclick = async () => {
          const ok = await PC.ui.confirm({ title: "Régénérer vos créneaux", message: "Les créneaux libres des 21 prochains jours seront recalculés à partir de vos horaires récurrents. Les rendez-vous existants sont conservés.", confirmLabel: "Régénérer", icon: "rotate-ccw" });
          if (!ok) return;
          const res = await PC.api.planning.generate(21);
          const count = res && res.data ? res.data.created : 0;
          await PC.apiBridge.hydrateSlots();
          PC.ui.toast(`${count} nouveau(x) créneau(x) publié(s).`, "success");
          refresh();
        };
        const form = document.getElementById("oneOffSlotForm");
        if (form) form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const date = form.elements.date.value;
          const time = form.elements.time.value;
          if (!date || !time) { PC.ui.toast("Renseignez une date et une heure.", "error"); return; }
          const res = await PC.remote.addSlot(user.id, { date, time });
          if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
          PC.ui.toast(`Créneau du ${U.formatDate(date)} à ${time} publié.`, "success");
          refresh();
        });
      }
    },

    appointments: {
      title: "Rendez-vous",
      subtitle: "Tous les rendez-vous de votre cabinet",
      render: () => `
        <div class="view-head">
          <div><h2>Tous mes rendez-vous</h2><p>Confirmez, terminez ou annulez les rendez-vous reçus.</p></div>
          <div class="view-head-actions"><button class="btn btn-outline" data-export-csv>${icon("download")} Exporter (CSV)</button></div>
        </div>
        <div class="admin-toolbar">
          <div class="seg" id="doctorApptSeg">
            ${["all", "pending", "confirmed", "completed", "cancelled"].map((s) => `<button class="${s === "all" ? "is-active" : ""}" data-appt-filter="${s}">${s === "all" ? "Tous" : PC.config.statusLabels[s]}</button>`).join("")}
          </div>
          <label class="search-field" style="max-width:320px"><i data-lucide="search"></i><input type="search" id="doctorApptSearch" placeholder="Rechercher un patient, un code…"></label>
        </div>
        <div class="panel"><div class="appt-list" id="doctorApptList"></div></div>`,
      mount: () => {
        let filter = "all";
        let query = "";
        const renderList = () => {
          const mount = document.getElementById("doctorApptList");
          if (!mount) return;
          const list = appointments().filter((a) => (filter === "all" || a.status === filter) && (!query || U.normalize(`${a.childName} ${a.parentName} ${a.code}`).includes(query)));
          mount.innerHTML = list.length ? list.map((a) => apptRow(a)).join("") : PC.ui.emptyState({ icon: "calendar-x", title: "Aucun rendez-vous", text: "Aucun rendez-vous ne correspond à ce filtre." });
          PC.icons();
        };
        renderList();
        PC.util.$$("[data-appt-filter]").forEach((btn) => {
          btn.addEventListener("click", () => {
            PC.util.$$("[data-appt-filter]").forEach((b) => b.classList.remove("is-active"));
            btn.classList.add("is-active");
            filter = btn.getAttribute("data-appt-filter");
            renderList();
          });
        });
        const search = document.getElementById("doctorApptSearch");
        if (search) search.addEventListener("input", U.debounce(() => { query = U.normalize(search.value); renderList(); }, 160));
        const exportBtn = document.querySelector("[data-export-csv]");
        if (exportBtn) exportBtn.addEventListener("click", () => {
          const rows = [["Date", "Heure", "Enfant", "Parent", "Téléphone", "Motif", "Statut", "Code"]]
            .concat(appointments().map((a) => [a.date, a.heure, a.childName, a.parentName, a.phone, a.motif, PC.config.statusLabels[a.status], a.code]));
          const csv = rows.map((r) => r.map((c) => `"${String(c == null ? "" : c).replace(/"/g, '""')}"`).join(";")).join("\n");
          U.downloadText(`pedicare-rendez-vous-${U.todayISO()}.csv`, `\ufeff${csv}`, "text/csv;charset=utf-8");
          PC.ui.toast("Export CSV généré.", "success");
        });
      }
    },

    patients: {
      title: "Mes patients",
      subtitle: "Enfants suivis par votre cabinet",
      render: () => {
        const map = new Map();
        appointments().forEach((a) => {
          const key = a.enfantId || `${a.childName}|${a.parentName}`;
          if (!map.has(key)) map.set(key, { name: a.childName, parent: a.parentName, phone: a.phone, count: 0, last: a.date, enfantId: a.enfantId });
          const entry = map.get(key);
          entry.count += 1;
          if (a.date > entry.last) entry.last = a.date;
        });
        const list = Array.from(map.values()).sort((a, b) => (b.last || "").localeCompare(a.last || ""));
        return `
          <div class="view-head"><div><h2>Patients du cabinet</h2><p>${list.length} patient(s) de démonstration suivis.</p></div></div>
          <div class="admin-toolbar">
            <label class="search-field" style="max-width:360px"><i data-lucide="search"></i><input type="search" id="patientSearch" placeholder="Rechercher un enfant ou un parent…"></label>
          </div>
          <div class="panel"><div class="table-wrap" style="border:0">
            <table class="data-table">
              <thead><tr><th>Patient</th><th>Parent</th><th>Téléphone</th><th>Âge</th><th>Consultations</th><th>Dernier RDV</th><th></th></tr></thead>
              <tbody id="patientTableBody">
                ${list.map((p) => {
                  const child = p.enfantId ? PC.Children.find(p.enfantId) : null;
                  return `<tr data-patient-row="${U.esc(U.normalize(p.name + " " + p.parent))}">
                    <td><div class="table-user"><span class="avatar avatar--sm">${icon("baby")}</span><div><b>${U.esc(p.name)}</b><small>Patient de démonstration</small></div></div></td>
                    <td>${U.esc(p.parent)}</td>
                    <td>${U.esc(p.phone || "—")}</td>
                    <td>${child ? U.ageFromBirth(child.birthDate) : "—"}</td>
                    <td><span class="badge badge--blue">${p.count}</span></td>
                    <td>${p.last ? U.formatDateShort(p.last) : "—"}</td>
                    <td class="table-actions"><button class="btn btn-soft btn-xs" data-patient-info="${U.esc(p.name)}|${U.esc(child ? child.birthDate : "")}|${U.esc(p.parent)}|${U.esc(p.phone || "")}">${icon("eye")} Fiche</button></td>
                  </tr>`;
                }).join("") || `<tr><td colspan="7" style="text-align:center;padding:30px;color:var(--muted)">Aucun patient pour le moment.</td></tr>`}
              </tbody>
            </table>
          </div></div>`;
      },
      mount: () => {
        const search = document.getElementById("patientSearch");
        if (search) search.addEventListener("input", U.debounce(() => {
          const q = U.normalize(search.value);
          PC.util.$$("[data-patient-row]").forEach((row) => {
            row.style.display = !q || row.getAttribute("data-patient-row").includes(q) ? "" : "none";
          });
        }, 150));
        document.querySelectorAll("[data-patient-info]").forEach((btn) => {
          btn.addEventListener("click", () => {
            const [name, birth, parent, phone] = btn.getAttribute("data-patient-info").split("|");
            const list = appointments().filter((a) => a.childName === name);
            PC.ui.open({
              title: name,
              subtitle: `Patient suivi par votre cabinet · ${list.length} consultation(s)`,
              size: "md",
              body: `<div class="recap-grid">
                  <div class="recap-item"><small>Date de naissance</small><b>${birth ? `${U.formatDate(birth)} (${U.ageFromBirth(birth)})` : "—"}</b></div>
                  <div class="recap-item"><small>Parent</small><b>${U.esc(parent)}</b></div>
                  <div class="recap-item"><small>Téléphone</small><b>${U.esc(phone || "—")}</b></div>
                  <div class="recap-item"><small>Dernière consultation</small><b>${list[0] ? U.formatDate(list[0].date) : "—"}</b></div>
                </div>
                <div class="panel mt-24"><div class="panel-head"><h3>${icon("clipboard-list")} Historique</h3></div>
                <div class="appt-list" style="padding:10px">${list.map((a) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 10px;border-bottom:1px solid var(--line);font-size:12px"><span>${U.formatDate(a.date)} · ${a.heure}</span>${PC.ui.statusBadge(a.status)}</div>`).join("") || "<p class='field-hint'>Aucun historique.</p>"}</div></div>`,
              foot: `<button class="btn btn-primary" data-modal-close>Fermer</button>`
            });
          });
        });
      }
    },

    evaluations: {
      title: "Mes évaluations",
      subtitle: "Avis et notes attribués par les parents",
      render: () => {
        const summary = PC.EvaluationService.summary(user.id);
        const reviews = PC.EvaluationService.forDoctor(user.id);
        return `
          <div class="view-head"><div><h2>Évaluations des parents</h2><p>Les avis de démonstration sont attribués après une consultation terminée.</p></div></div>
          <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr)">
            ${kpi("Note moyenne", `<span>${summary.average ? summary.average.toFixed(1) : "—"}</span><small>/5</small>`, "star", "amber", "Sur 5 étoiles")}
            ${kpi("Nombre d'avis", summary.count, "message-square", "", "Évaluations publiées")}
            ${kpi("Taux de satisfaction", `<span>${summary.count ? Math.round((summary.distribution.filter((d) => d.note >= 4).reduce((s, d) => s + d.count, 0) / summary.count) * 100) : 0}</span><small>%</small>`, "heart", "teal", "Avis 4 et 5 étoiles")}
          </div>
          <div class="dash-grid dash-grid--2-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("message-square")} Tous les avis</h3><span class="pill-demo">${icon("info")} Avis de démonstration</span></div>
              <div class="panel-body"><div class="review-list">
                ${reviews.length ? reviews.map((e) => `<div class="review">
                  <div class="review-head"><b>${U.esc(e.parentName)}</b><small>${U.relative(e.date)}</small></div>
                  <div style="margin-top:5px">${PC.ui.ratingStars(e.note)}</div>
                  <p>${U.esc(e.commentaire || "Avis sans commentaire.")}</p>
                </div>`).join("") : `<p class="field-hint">Aucun avis pour le moment.</p>`}
              </div></div>
            </div>
            <div class="panel">
              <div class="panel-head"><h3>${icon("chart-column")} Répartition des notes</h3></div>
              <div class="panel-body">
                <div class="donut-wrap" style="flex-direction:column;align-items:stretch;gap:22px">
                  <div style="display:flex;align-items:center;gap:20px">
                    ${(() => {
                      const total = summary.count || 1;
                      const colors = ["#14b8a6", "#2563eb", "#f59e0b", "#f97316", "#e11d48"];
                      let acc = 0;
                      const stops = summary.distribution.map((d, i) => {
                        const start = acc;
                        acc += (d.count / total) * 100;
                        return `${colors[i]} ${start}% ${acc}%`;
                      });
                      return `<div class="donut" style="background:conic-gradient(${stops.join(",")})"><div class="donut-center"><b>${summary.average ? summary.average.toFixed(1) : "—"}</b><small>/ 5</small></div></div>`;
                    })()}
                    <div class="donut-legend" style="flex:1">
                      ${summary.distribution.map((d, i) => `<span><i style="background:${["#14b8a6", "#2563eb", "#f59e0b", "#f97316", "#e11d48"][i]}"></i>${d.note} étoile(s)<b>${d.count}</b></span>`).join("")}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>`;
      }
    },

    profile: {
      title: "Mon profil",
      subtitle: "Informations professionnelles et personnelles",
      render: () => {
        const d = doctor();
        return `
          <div class="view-head"><div><h2>Profil professionnel</h2><p>Ces informations sont visibles par les parents dans l'annuaire public.</p></div>
            <div class="view-head-actions"><a class="btn btn-outline" href="doctor.html?id=${user.id}" target="_blank">${icon("external-link")} Voir ma fiche publique</a></div></div>
          <div class="dash-grid dash-grid--1-1">
            <div class="panel">
              <div class="panel-head"><h3>${icon("stethoscope")} Informations professionnelles</h3>${PC.ui.statusBadge(user.status)}</div>
              <div class="panel-body">
                <form id="doctorProfileForm" class="form-grid" novalidate>
                  <div class="field"><label for="dpFirst">Prénom <span class="req">*</span></label><input id="dpFirst" name="firstName" value="${U.esc(d.firstName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="dpLast">Nom <span class="req">*</span></label><input id="dpLast" name="lastName" value="${U.esc(d.lastName)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="dpSpecialty">Spécialité</label><select id="dpSpecialty" name="specialty">${PC.config.specialties.map((s) => `<option ${s === d.specialty ? "selected" : ""}>${U.esc(s)}</option>`).join("")}</select></div>
                  <div class="field"><label for="dpDistrict">Quartier</label><select id="dpDistrict" name="district">${PC.config.districts.map((s) => `<option ${s === d.district ? "selected" : ""}>${U.esc(s)}</option>`).join("")}</select></div>
                  <div class="field field--full"><label for="dpClinic">Adresse du cabinet</label><input id="dpClinic" name="clinic" value="${U.esc(d.clinic)}"></div>
                  <div class="field"><label for="dpPhone">Téléphone</label><input id="dpPhone" name="phone" value="${U.esc(d.phone)}"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                  <div class="field"><label for="dpFee">Tarif (DA)</label><input id="dpFee" name="fee" type="number" min="0" step="100" value="${d.fee}"></div>
                  <div class="field"><label for="dpExperience">Expérience (années)</label><input id="dpExperience" name="experience" type="number" min="0" max="60" value="${d.experience}"></div>
                  <div class="field"><label for="dpInas">N° d'agrément</label><input id="dpInas" name="inas" value="${U.esc(d.inas || "")}"></div>
                  <div class="field field--full"><label for="dpBio">Présentation</label><textarea id="dpBio" name="bio" rows="3">${U.esc(d.bio)}</textarea></div>
                  <div class="field field--full"><button class="btn btn-primary" type="submit">${icon("save")} Enregistrer</button></div>
                </form>
              </div>
            </div>
            <div class="stack-20">
              <div class="panel">
                <div class="panel-head"><h3>${icon("lock")} Compte & sécurité</h3></div>
                <div class="panel-body">
                  <div class="recap-item"><small>Adresse e-mail</small><b>${U.esc(user.email)}</b></div>
                  <div class="recap-item" style="margin-top:8px"><small>Statut du profil</small>${PC.ui.statusBadge(user.status)}</div>
                  <div class="recap-item" style="margin-top:8px"><small>Compte créé</small><b>${U.formatDate(user.createdAt)}</b></div>
                  <form id="doctorPasswordForm" class="form-grid mt-24" novalidate>
                    <div class="field field--full"><label for="dCurPw">Mot de passe actuel</label><input id="dCurPw" name="current" type="password" data-pw><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                    <div class="field"><label for="dNewPw">Nouveau</label><input id="dNewPw" name="password" type="password"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                    <div class="field"><label for="dConfPw">Confirmation</label><input id="dConfPw" name="confirm" type="password"><span class="field-error">${icon("circle-alert")}<span data-error-text></span></span></div>
                    <div class="field field--full"><button class="btn btn-outline btn-block" type="submit">${icon("key-round")} Modifier le mot de passe</button></div>
                  </form>
                </div>
              </div>
              <div class="panel">
                <div class="panel-head"><h3>${icon("clipboard-list")} Secrétaires associées</h3></div>
                <div class="panel-body" style="display:grid;gap:10px">
                  ${PC.pediatricians.secretariesOf(user.id).map((s) => `<div style="display:flex;gap:10px;align-items:center">${PC.ui.avatar(s, "avatar--sm")}<div><b style="font-size:12.5px">${U.esc(s.firstName)} ${U.esc(s.lastName)}</b><small style="display:block;font-size:11px;color:var(--muted)">${U.esc(s.email)}</small></div></div>`).join("") || `<p class="field-hint">Aucune secrétaire associée.</p>`}
                </div>
              </div>
            </div>
          </div>`;
      },
      mount: () => {
        const form = document.getElementById("doctorProfileForm");
        if (form) form.addEventListener("submit", async (e) => {
          e.preventDefault();
          const result = PC.ui.validate(form, [
            { name: "firstName", required: true }, { name: "lastName", required: true },
            { name: "phone", required: true, checks: [PC.ui.rules.phone] }
          ]);
          if (!result.ok) return;
          const saved = await PC.remote.updateDoctorProfile({
            firstName: result.values.firstName.trim(), lastName: result.values.lastName.trim(),
            specialty: result.values.specialty, district: result.values.district,
            clinic: result.values.clinic, phone: result.values.phone,
            fee: Number(result.values.fee || 0), experienceYears: Number(result.values.experience || 0),
            inas: result.values.inas, bio: result.values.bio
          });
          if (!saved.ok) { PC.ui.toast(saved.error, "error"); return; }
          user = PC.auth.current();
          PC.ui.toast("Profil professionnel mis à jour.", "success");
          shell.route("profile");
        });
        const pw = document.getElementById("doctorPasswordForm");
        if (pw) pw.addEventListener("submit", async (e) => {
          e.preventDefault();
          const result = PC.ui.validate(pw, [
            { name: "current", required: true },
            { name: "password", required: true, checks: [PC.ui.rules.password] },
            { name: "confirm", required: true, checks: [PC.ui.rules.match("password", "Les mots de passe")] }
          ]);
          if (!result.ok) return;
          const response = await PC.remote.changePassword(result.values.current, result.values.password);
          if (!response.ok) { PC.ui.alertBox(pw, response.error, "error"); return; }
          pw.reset();
          PC.ui.alertBox(pw, "Mot de passe modifié.", "success");
          PC.ui.toast("Mot de passe modifié.", "success");
        });
      }
    },

    notifications: {
      title: "Notifications",
      subtitle: "Réservations, annulations et avis",
      render: () => `
        <div class="view-head"><div><h2>Notifications</h2><p>Alertes internes de démonstration liées à votre activité.</p></div>
          <button class="btn btn-outline" data-read-all>${icon("check-check")} Tout marquer comme lu</button></div>
        <div class="panel"><div class="notif-list">
          ${PC.Notifications.forUser(user.id).map((n) => `<div class="notif-item ${n.read ? "" : "is-unread"}">
            <span class="notif-ic ${n.type === "warning" ? "amber" : n.type === "success" ? "teal" : n.type === "info" ? "violet" : ""}">${icon(n.type === "warning" ? "triangle-alert" : n.type === "success" ? "circle-check-big" : n.type === "appointment" ? "calendar-check" : "info")}</span>
            <div class="notif-body"><b>${U.esc(n.title)}</b><p>${U.esc(n.message)}</p><small>${U.relative(n.createdAt)}</small></div>
            ${n.read ? "" : '<span class="notif-unread-dot"></span>'}
          </div>`).join("") || PC.ui.emptyState({ icon: "bell-off", title: "Aucune notification", text: "Vos alertes apparaîtront ici." })}
        </div></div>`
    }
  };

  /* --------------------------- Actions --------------------------- */
  function apptDetail(id) {
    const a = PC.appointments.find(id);
    if (!a) return;
    const child = PC.Children.find(a.enfantId);
    PC.ui.open({
      title: `Rendez-vous · ${U.esc(a.childName)}`,
      subtitle: `${U.formatDate(a.date)} à ${a.heure} · ${U.esc(a.parentName)}`,
      body: `<div class="flex items-center justify-between mb-16" style="display:flex;align-items:center;justify-content:space-between;gap:10px">
          <span class="appt-code" style="font-size:13px;padding:5px 10px">${icon("key-round")} ${U.esc(a.code)}</span>
          ${PC.ui.statusBadge(a.status)}
        </div>
        <div class="recap-grid">
          <div class="recap-item"><small>Enfant</small><b>${U.esc(a.childName)}</b></div>
          <div class="recap-item"><small>Parent</small><b>${U.esc(a.parentName)}</b></div>
          <div class="recap-item"><small>Téléphone</small><b>${U.esc(a.phone || "—")}</b></div>
          <div class="recap-item"><small>Motif</small><b>${U.esc(a.motif)}</b></div>
          <div class="recap-item"><small>Date</small><b>${U.weekday(a.date)} ${U.formatDate(a.date)}</b></div>
          <div class="recap-item"><small>Heure</small><b>${a.heure}</b></div>
          ${child ? `<div class="recap-item"><small>Date de naissance</small><b>${U.formatDate(child.birthDate)} (${U.ageFromBirth(child.birthDate)})</b></div><div class="recap-item"><small>Groupe sanguin</small><b>${U.esc(child.bloodType)}</b></div>` : ""}
          ${child && child.notes ? `<div class="recap-item" style="grid-column:1/-1"><small>Notes médicales</small><b>${U.esc(child.notes)}</b></div>` : ""}
        </div>`,
      foot: `<button class="btn btn-ghost" data-modal-close>Fermer</button>
        ${a.status === "pending" ? `<button class="btn btn-primary" data-appt-confirm="${a.id}">${icon("check")} Confirmer</button>` : ""}
        ${["pending", "confirmed"].includes(a.status) ? `<button class="btn btn-danger" data-appt-cancel="${a.id}">${icon("x")} Annuler</button>` : ""}`
    });
  }

  async function cancel(id) {
    const a = PC.appointments.find(id);
    if (!a) return;
    const ok = await PC.ui.confirm({
      title: "Annuler ce rendez-vous ?",
      message: `Le rendez-vous de <b>${U.esc(a.childName)}</b> le ${U.formatDate(a.date)} à ${a.heure} sera annulé et le parent sera notifié (démonstration).`,
      confirmLabel: "Annuler le rendez-vous", tone: "danger", icon: "calendar-x"
    });
    if (!ok) return;
    const res = await PC.remote.cancel(id, { by: "pédiatre", reason: "Annulation par le cabinet" });
    if (!res.ok) { PC.ui.toast(res.error, "error"); return; }
    PC.ui.toast("Rendez-vous annulé, le créneau est libéré.", "success");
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
          if (res.ok) { PC.ui.toast("Rendez-vous confirmé, le parent a été notifié.", "success"); shell.route(shell.currentView); }
          else PC.ui.toast(res.error, "error");
        });
        return;
      }
      const complete = get("data-appt-complete");
      if (complete) {
        PC.remote.complete(complete.getAttribute("data-appt-complete")).then((res) => {
          if (res.ok) { PC.ui.toast("Consultation marquée comme terminée. Le parent peut désormais vous évaluer.", "success"); shell.route(shell.currentView); }
          else PC.ui.toast(res.error, "error");
        });
        return;
      }
      const cancelBtn = get("data-appt-cancel");
      if (cancelBtn) { cancel(cancelBtn.getAttribute("data-appt-cancel")); return; }
    });
  }

  function init() {
    const account = PC.shell.requireRole("pediatre");
    if (!account) return;
    user = account;
    bindDelegation();
    shell = PC.shell.mount({
      user,
      defaultView: "accueil",
      nav: [
        { id: "accueil", label: "Tableau de bord", icon: "layout-dashboard" },
        { id: "planning", label: "Mon planning", icon: "calendar-days" },
        { id: "slots", label: "Mes créneaux", icon: "calendar-clock" },
        { id: "appointments", label: "Rendez-vous", icon: "calendar-check" },
        { id: "patients", label: "Mes patients", icon: "baby" },
        { id: "evaluations", label: "Évaluations", icon: "star" },
        { id: "profile", label: "Mon profil", icon: "user-round" }
      ],
      views,
      onChange: () => {
        /* le re-rendu et le montage de la vue sont gérés par PC.shell.refreshView */
        PC.icons();
      }
    });
  }

  return { init };
})();

document.addEventListener("DOMContentLoaded", () => PC.pediatricianDashboard.init());
