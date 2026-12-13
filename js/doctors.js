/* ==========================================================================
   PediCare — doctors.js
   Annuaire public des pédiatres : recherche, filtres, cartes, fiche détaillée.
   ========================================================================== */
PC.doctorsDirectory = (() => {
  const U = PC.util;
  const icon = PC.icon;

  function doctorCard(doc) {
    const rating = PC.pediatricians.ratings(doc.id);
    const fee = U.money(doc.fee);
    return `
      <article class="doctor-card" data-doctor-card data-name="${U.esc(doc.firstName + " " + doc.lastName)}" data-district="${U.esc(doc.district)}">
        <div class="doctor-card-top">
          <div class="doctor-photo">
            ${doc.photo
              ? `<img src="${U.esc(doc.photo)}" alt="Portrait du Dr ${U.esc(doc.firstName)} ${U.esc(doc.lastName)} (démonstration)" loading="lazy">`
              : `<div style="display:grid;place-items:center;height:100%;font-family:var(--font-display);font-size:34px;color:var(--blue-700)">${U.esc(PC.util.initials(doc.firstName, doc.lastName))}</div>`}
            <span class="badge badge--teal">${icon("stethoscope")} ${U.esc(doc.district)}</span>
            <span class="verified">${icon("badge-check")} Profil vérifié</span>
          </div>
        </div>
        <div class="doctor-body">
          <div>
            <h3 class="doctor-name">Dr. ${U.esc(doc.firstName)} ${U.esc(doc.lastName)}</h3>
            <div class="doctor-specialty">${icon("heart-pulse")} ${U.esc(doc.specialty)}</div>
          </div>
          <div class="doctor-rating">${PC.ui.ratingStars(rating.average, rating.count)}</div>
          <ul class="doctor-meta">
            <li>${icon("mail")}<span>${U.esc(doc.email)}</span></li>
            <li>${icon("phone")}<span>${U.esc(doc.phone)}</span></li>
            <li>${icon("map-pin")}<span>${U.esc(doc.clinic)}</span></li>
            <li>${icon("wallet")}<span>Consultation : <b>${fee}</b> · ${doc.experience} ans d'expérience</span></li>
          </ul>
          <div class="doctor-actions">
            <a class="btn btn-primary" href="book.html?doctor=${encodeURIComponent(doc.id)}">${icon("calendar-plus")} Prendre rendez-vous</a>
            <a class="btn btn-outline" href="doctor.html?id=${encodeURIComponent(doc.id)}">${icon("user-round-search")} Voir les informations</a>
            <a class="btn btn-soft" href="register.html?role=secretaire&doctor=${encodeURIComponent(doc.id)}">${icon("user-plus")} Compte secrétaire</a>
          </div>
        </div>
      </article>`;
  }

  function cardSkeleton() {
    return `<article class="doctor-card" aria-hidden="true">
      <div class="doctor-card-top"><div class="doctor-photo skeleton"></div></div>
      <div class="doctor-body">
        <div class="skeleton" style="height:18px;width:60%;margin-bottom:9px"></div>
        <div class="skeleton" style="height:12px;width:42%"></div>
        <div class="skeleton" style="height:12px;width:88%;margin-top:18px"></div>
        <div class="skeleton" style="height:12px;width:76%;margin-top:9px"></div>
        <div class="skeleton" style="height:34px;margin-top:22px"></div>
      </div>
    </article>`;
  }

  function grid({ gridId, countId, searchId, districtId, specialtyId, sortId, emptyAction = "", pageSize = 0 }) {
    const grid = document.getElementById(gridId);
    if (!grid) return;
    const search = searchId ? document.getElementById(searchId) : null;
    const district = districtId ? document.getElementById(districtId) : null;
    const specialty = specialtyId ? document.getElementById(specialtyId) : null;
    const sort = sortId ? document.getElementById(sortId) : null;
    const count = countId ? document.getElementById(countId) : null;
    let limit = pageSize || 0;

    const render = () => {
      const list = PC.pediatricians.search({
        query: search ? search.value : "",
        district: district ? district.value : "",
        specialty: specialty ? specialty.value : "",
        sort: sort ? sort.value : ""
      });
      if (count) count.innerHTML = `<b>${list.length}</b> pédiatre${list.length > 1 ? "s" : ""} trouvé${list.length > 1 ? "s" : ""}`;
      if (!list.length) {
        grid.innerHTML = PC.ui.emptyState({
          icon: "search-x",
          title: "Aucun pédiatre ne correspond à votre recherche",
          text: "Essayez un autre nom de médecin, changez de quartier ou réinitialisez les filtres pour afficher tous les profils de démonstration.",
          action: `<button class="btn btn-outline" data-reset-filters>${icon("rotate-ccw")} Réinitialiser les filtres</button>`
        });
        const reset = grid.querySelector("[data-reset-filters]");
        if (reset) reset.onclick = () => {
          if (search) search.value = "";
          if (district) district.value = "";
          if (specialty) specialty.value = "";
          render();
        };
        PC.icons();
        return;
      }
      const visible = limit ? list.slice(0, limit) : list;
      grid.innerHTML = visible.map(doctorCard).join("");
      const more = document.getElementById("doctorsMore");
      if (more) {
        more.style.display = list.length > visible.length ? "" : "none";
        more.onclick = () => { limit = 0; render(); more.style.display = "none"; };
      }
      PC.icons();
    };

    if (search) search.addEventListener("input", U.debounce(render, 180));
    if (district) district.addEventListener("change", render);
    if (specialty) specialty.addEventListener("change", render);
    if (sort) sort.addEventListener("change", render);
    grid.innerHTML = Array.from({ length: 3 }, cardSkeleton).join("");
    setTimeout(render, 120);
    return { render };
  }

  function fillDistricts(selectId) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = select.value;
    const list = PC.pediatricians.districts();
    select.innerHTML = `<option value="">Tous les quartiers</option>` +
      list.map((d) => `<option value="${U.esc(d)}">${U.esc(d)}</option>`).join("");
    select.value = current;
  }

  function fillSpecialties(selectId) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const current = select.value;
    const list = PC.pediatricians.specialties();
    select.innerHTML = `<option value="">Toutes les spécialités</option>` +
      list.map((s) => `<option value="${U.esc(s)}">${U.esc(s)}</option>`).join("");
    select.value = current;
  }

  /* ---------- Fiche pédiatre (doctor.html) ---------- */
  function renderProfile() {
    const mount = document.getElementById("doctorProfile");
    if (!mount) return;
    const id = U.param("id");
    const doctor = id ? PC.pediatricians.find(id) : null;
    if (!doctor) {
      mount.innerHTML = PC.ui.emptyState({
        icon: "user-round-x",
        title: "Fiche introuvable",
        text: "Ce pédiatre n'existe pas ou son profil n'est plus visible dans l'annuaire de démonstration.",
        action: `<a class="btn btn-primary" href="doctors.html">${icon("arrow-left")} Retour à l'annuaire</a>`
      });
      PC.icons();
      document.title = "Fiche introuvable — PediCare";
      return;
    }
    document.title = `Dr. ${doctor.firstName} ${doctor.lastName} — PediCare`;
    const rating = PC.pediatricians.ratings(doctor.id);
    const reviews = PC.pediatricians.reviews(doctor.id);
    const days = PC.planning.upcomingDays(doctor.id, 7);
    const totalFree = days.reduce((sum, d) => sum + d.open.length, 0);
    const schedules = (doctor.schedules || []).map((s) => {
      const dayName = PC.config.weekdays[s.day];
      return `<div class="schedule-row ${s.open && s.slots.length ? "" : "is-closed"}">
        <b>${dayName}</b>
        <span>${s.open && s.slots.length ? `${s.slots[0]} – ${s.slots[s.slots.length - 1]} · ${s.slots.length} créneaux` : "Fermé"}</span>
      </div>`;
    }).join("");

    const nextFreeDays = days.filter((d) => d.open.length).slice(0, 6);

    mount.innerHTML = `
      <div class="breadcrumb mb-16">
        <a href="index.html">Accueil</a> ${icon("chevron-right")}
        <a href="doctors.html">Nos pédiatres</a> ${icon("chevron-right")}
        <b>Dr. ${U.esc(doctor.lastName)}</b>
      </div>
      <div class="profile-layout">
        <div>
          <div class="profile-card">
            <div class="profile-cover"></div>
            <div class="profile-head">
              <div class="profile-photo">
                ${doctor.photo ? `<img src="${U.esc(doctor.photo)}" alt="Dr ${U.esc(doctor.firstName)} ${U.esc(doctor.lastName)}">`
                  : `<div style="display:grid;place-items:center;height:100%;font-family:var(--font-display);font-size:34px">${U.esc(U.initials(doctor.firstName, doctor.lastName))}</div>`}
              </div>
              <div class="profile-id">
                <h1>Dr. ${U.esc(doctor.firstName)} ${U.esc(doctor.lastName)}</h1>
                <div class="specialty">${icon("stethoscope")} ${U.esc(doctor.specialty)} · ${doctor.experience} ans d'expérience</div>
                <div class="meta-row">
                  <span class="badge badge--success">${icon("badge-check")} Profil validé</span>
                  <span class="badge badge--blue">${icon("map-pin")} ${U.esc(doctor.district)}</span>
                  <span class="badge">${icon("calendar-clock")} ${totalFree} créneaux libres / 7 j</span>
                  <span class="badge badge--warn">Données de démonstration</span>
                </div>
              </div>
            </div>
            <div class="profile-body">
              <div class="profile-section-title">${icon("user-round")} À propos du praticien</div>
              <p class="profile-about">${U.esc(doctor.bio || "Profil de démonstration.")}</p>

              <div class="profile-section-title">${icon("contact")} Coordonnées du cabinet</div>
              <div class="info-grid">
                <div class="info-item"><span class="ii-ic">${icon("mail")}</span><span><small>Adresse e-mail</small><b>${U.esc(doctor.email)}</b></span></div>
                <div class="info-item"><span class="ii-ic">${icon("phone")}</span><span><small>Téléphone</small><b>${U.esc(doctor.phone)}</b></span></div>
                <div class="info-item"><span class="ii-ic">${icon("map-pin")}</span><span><small>Adresse du cabinet</small><b>${U.esc(doctor.clinic)}</b></span></div>
                <div class="info-item"><span class="ii-ic">${icon("building-2")}</span><span><small>Quartier</small><b>${U.esc(doctor.district)}, Tiaret</b></span></div>
                <div class="info-item"><span class="ii-ic">${icon("wallet")}</span><span><small>Tarif indicatif</small><b>${U.money(doctor.fee)}</b></span></div>
                <div class="info-item"><span class="ii-ic">${icon("languages")}</span><span><small>Langues parlées</small><b>${U.esc((doctor.languages || []).join(" · "))}</b></span></div>
              </div>

              <div class="profile-section-title">${icon("calendar-days")} Horaires de consultation</div>
              <div class="schedule-list">${schedules}</div>
              <p class="field-hint mt-16">${icon("info")} Horaires indicatifs de démonstration. Le secrétariat du cabinet confirme les disponibilités réelles.</p>

              <div class="profile-section-title">${icon("star")} Avis des parents (démonstration)</div>
              <div class="d-flex items-center gap-16 mb-16" style="display:flex;align-items:center;gap:18px;flex-wrap:wrap">
                <div style="font-family:var(--font-display);font-size:38px;font-weight:800;letter-spacing:-.04em;color:var(--navy);line-height:1">${rating.average ? rating.average.toFixed(1) : "—"}<span style="font-size:15px;color:var(--muted)"> / 5</span></div>
                <div>${PC.ui.ratingStars(rating.average, rating.count)}</div>
                <span class="badge badge--violet">${icon("message-square")} ${reviews.length} avis de démonstration</span>
              </div>
              <div class="review-list">
                ${reviews.length ? reviews.slice(0, 4).map((r) => `
                  <div class="review">
                    <div class="review-head"><b>${U.esc(r.parentName)}</b><small>${U.relative(r.date)}</small></div>
                    <div style="margin-top:5px">${PC.ui.ratingStars(r.note)}</div>
                    <p>${U.esc(r.commentaire || "Avis sans commentaire.")}</p>
                  </div>`).join("") : `<p class="text-muted" style="font-size:13px">Aucun avis pour le moment.</p>`}
              </div>
            </div>
          </div>
        </div>

        <aside class="profile-aside">
          <div class="aside-card">
            <h3>${icon("calendar-plus")} Réserver un créneau</h3>
            <p>Prochaine disponibilité de démonstration chez le Dr ${U.esc(doctor.lastName)}.</p>
            <div class="aside-price"><b>${U.money(doctor.fee)}</b><span>/ consultation</span></div>
            <div class="mini-cal" style="grid-template-columns:repeat(4,1fr)">
              ${nextFreeDays.map((d) => `
                <a class="btn ${d.open.length ? "btn-soft-teal" : "btn-ghost"} btn-sm" style="flex-direction:column;gap:2px;padding:9px 4px;height:auto"
                   href="book.html?doctor=${encodeURIComponent(doctor.id)}&date=${encodeURIComponent(d.date)}">
                  <span style="font-size:10px;text-transform:uppercase;letter-spacing:.04em">${d.weekdayShort}</span>
                  <b style="font-family:var(--font-display);font-size:15px">${d.dayNumber}</b>
                  <span style="font-size:9px">${d.open.length} libres</span>
                </a>`).join("")}
            </div>
            <a class="btn btn-primary btn-block mt-16" href="book.html?doctor=${encodeURIComponent(doctor.id)}">${icon("calendar-check")} Continuer vers la réservation</a>
            <a class="btn btn-outline btn-block mt-8" href="register.html?role=secretaire&doctor=${encodeURIComponent(doctor.id)}">${icon("user-plus")} Créer un compte secrétaire</a>
            <p class="field-hint mt-16">La confirmation de rendez-vous est générée automatiquement au format PDF avec un code de vérification unique.</p>
          </div>
          <div class="aside-card">
            <h3>${icon("map-pin")} Localisation</h3>
            <div class="location-card mt-16">
              <span class="ic-wrap">${icon("map-pinned")}</span>
              <div><b>${U.esc(doctor.clinic)}</b><small>${U.esc(doctor.district)}, Tiaret 14000</small></div>
            </div>
            <ul class="aside-list">
              <li>${icon("check")} Cabinet de démonstration, données fictives</li>
              <li>${icon("check")} Accès facilité pour les familles</li>
              <li>${icon("check")} Secrétariat joignable ${U.esc(doctor.hours)}</li>
            </ul>
          </div>
        </aside>
      </div>`;
    PC.icons();
  }

  return { doctorCard, grid, fillDistricts, fillSpecialties, renderProfile };
})();
