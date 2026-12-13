/* ==========================================================================
   PediCare — ui.js
   Primitives d'interface : notifications (toasts), fenêtres modales,
   confirmations, validation de formulaires, badges, états vides.
   ========================================================================== */
PC.ui = (() => {
  const { $, esc, icons } = {
    $: (s, r = document) => r.querySelector(s),
    esc: (v) => PC.util.esc(v),
    icons: () => PC.icons()
  };

  /* ---------------- Toast ---------------- */
  let toastRoot = null;
  const ICONS = { success: "circle-check-big", error: "circle-alert", warn: "triangle-alert", info: "info" };
  const TITLES = { success: "Succès", error: "Erreur", warn: "Attention", info: "Information" };

  function toast(message, type = "success", title) {
    if (!toastRoot) {
      toastRoot = document.createElement("div");
      toastRoot.className = "toast-root";
      toastRoot.setAttribute("role", "status");
      toastRoot.setAttribute("aria-live", "polite");
      document.body.appendChild(toastRoot);
    }
    const el = document.createElement("div");
    el.className = `toast toast--${type}`;
    el.innerHTML = `
      <i data-lucide="${ICONS[type] || "info"}" class="toast-ic"></i>
      <div class="toast-body"><b>${esc(title || TITLES[type] || "Information")}</b><span>${esc(message)}</span></div>`;
    toastRoot.appendChild(el);
    icons();
    const dismiss = () => {
      el.classList.add("is-out");
      setTimeout(() => el.remove(), 260);
    };
    const timer = setTimeout(dismiss, type === "error" ? 5200 : 3800);
    el.addEventListener("click", () => { clearTimeout(timer); dismiss(); });
    return dismiss;
  }

  /* ---------------- Modal ---------------- */
  let root = null;
  let overlay = null;
  const stack = [];

  function ensureRoot() {
    if (root) return;
    root = document.createElement("div");
    root.className = "modal-root";
    root.innerHTML = `<div class="modal-overlay" data-modal-overlay></div><div data-modal-stack></div>`;
    document.body.appendChild(root);
    overlay = $(".modal-overlay", root);
    overlay.addEventListener("click", () => closeAll());
  }

  const SIZES = { sm: "modal-dialog--sm", md: "", lg: "modal-dialog--lg", xl: "modal-dialog--xl" };

  function open({ title = "", subtitle = "", body = "", foot = "", size = "md", onMount, closable = true, className = "" }) {
    ensureRoot();
    const dialog = document.createElement("div");
    dialog.className = `modal-dialog ${SIZES[size] || ""} ${className}`.trim();
    dialog.setAttribute("role", "dialog");
    dialog.setAttribute("aria-modal", "true");
    dialog.innerHTML = `
      <div class="modal-head">
        <div><h2>${title}</h2>${subtitle ? `<p>${subtitle}</p>` : ""}</div>
        ${closable ? `<button class="modal-x" data-modal-close aria-label="Fermer">${PC.icon("x")}</button>` : ""}
      </div>
      <div class="modal-body">${body}</div>
      ${foot ? `<div class="modal-foot">${foot}</div>` : ""}`;
    $("[data-modal-stack]", root).appendChild(dialog);
    root.classList.add("is-open");
    document.body.style.overflow = "hidden";
    const api = {
      el: dialog,
      close: () => close(dialog),
      setBody: (html) => { $(".modal-body", dialog).innerHTML = html; icons(); },
      setFoot: (html) => {
        let f = $(".modal-foot", dialog);
        if (!f) { f = document.createElement("div"); f.className = "modal-foot"; dialog.appendChild(f); }
        f.innerHTML = html; icons();
      },
      setTitle: (t, s) => {
        const h = $(".modal-head > div", dialog);
        h.innerHTML = `<h2>${t}</h2>${s ? `<p>${s}</p>` : ""}`;
      }
    };
    dialog.addEventListener("click", (e) => {
      if (e.target.closest("[data-modal-close]")) api.close();
    });
    dialog.__api = api;
    stack.push(dialog);
    icons();
    document.dispatchEvent(new CustomEvent("pc:modal-open"));
    if (typeof onMount === "function") setTimeout(() => onMount(dialog, api), 0);
    const focusable = dialog.querySelector("input, select, textarea, button:not([data-modal-close])");
    if (focusable) setTimeout(() => focusable.focus({ preventScroll: true }), 120);
    return api;
  }

  function close(dialog) {
    const idx = stack.lastIndexOf(dialog);
    if (idx === -1) return;
    stack.splice(idx, 1);
    dialog.remove();
    if (!stack.length) {
      root.classList.remove("is-open");
      document.body.style.overflow = "";
      document.dispatchEvent(new CustomEvent("pc:modal-close"));
    }
  }

  function closeAll() {
    while (stack.length) close(stack[stack.length - 1]);
  }

  function confirm({ title = "Confirmation", message = "", confirmLabel = "Confirmer", cancelLabel = "Annuler", tone = "primary", icon = "circle-help" } = {}) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (value) => {
        if (settled) return;
        settled = true; resolve(value);
        m.close();
      };
      const m = open({
        size: "sm",
        title,
        body: `<div class="confirm-box">
            <div class="confirm-ic ${tone === "danger" ? "is-danger" : ""}">${PC.icon(icon)}</div>
            <p>${message}</p>
          </div>`,
        foot: `<button class="btn btn-ghost" data-cancel>${esc(cancelLabel)}</button>
               <button class="btn ${tone === "danger" ? "btn-danger-solid" : "btn-primary"}" data-ok>${esc(confirmLabel)}</button>`,
        onMount: (dialog) => {
          dialog.querySelector("[data-ok]").onclick = () => done(true);
          dialog.querySelector("[data-cancel]").onclick = () => done(false);
        }
      });
      m.el.addEventListener("click", (e) => { if (e.target.closest("[data-modal-close]")) done(false); });
    });
  }

  /* ---------------- Champs & validation ---------------- */
  const field = ({ label, name, type = "text", value = "", placeholder = "", required = false, icon = "", options = null, autocomplete = "", hint = "", full = false, min, max, step, rows, extraClass = "", disabled = false }) => {
    const cls = `field${full ? " field--full" : ""}${extraClass ? " " + extraClass : ""}`;
    const req = required ? ` required` : "";
    const common = `name="${name}" id="f-${name}" ${req} placeholder="${esc(placeholder)}" ${autocomplete ? `autocomplete="${autocomplete}"` : ""} ${disabled ? "disabled" : ""}`;
    let control;
    if (type === "select") {
      control = `<select ${common}>${(options || []).map(o => {
        const v = typeof o === "string" ? o : o.value;
        const l = typeof o === "string" ? o : o.label;
        return `<option value="${esc(v)}" ${String(v) === String(value) ? "selected" : ""}>${esc(l)}</option>`;
      }).join("")}</select>`;
    } else if (type === "textarea") {
      control = `<textarea ${common} rows="${rows || 3}">${esc(value)}</textarea>`;
    } else if (type === "password") {
      control = `<div class="input-wrap has-toggle">${icon ? PC.icon(icon) : ""}
        <input type="password" ${common} value="${esc(value)}" data-pw>
        <button type="button" class="pw-toggle" data-pw-toggle aria-label="Afficher le mot de passe">${PC.icon("eye")}</button></div>`;
    } else {
      control = icon
        ? `<div class="input-wrap">${PC.icon(icon)}<input type="${type}" ${common} value="${esc(value)}" ${min != null ? `min="${min}"` : ""} ${max != null ? `max="${max}"` : ""} ${step ? `step="${step}"` : ""}></div>`
        : `<input type="${type}" ${common} value="${esc(value)}" ${min != null ? `min="${min}"` : ""} ${max != null ? `max="${max}"` : ""} ${step ? `step="${step}"` : ""}>`;
    }
    return `<div class="${cls}" data-field="${name}">
      <label for="f-${name}">${esc(label)}${required ? ' <span class="req">*</span>' : ""}</label>
      ${control}
      ${type === "password" ? `<div class="pw-strength" data-pw-strength data-level="0"><i></i><i></i><i></i><i></i></div>` : ""}
      ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ""}
      <span class="field-error">${PC.icon("circle-alert")}<span data-error-text></span></span>
    </div>`;
  };

  const fieldOf = (input) => {
    if (!input || !input.closest) return null;
    const holder = input.closest("[data-field]");
    if (holder) return holder.classList.contains("field") ? holder : (holder.querySelector(".field") || holder);
    return input.closest(".field");
  };

  const setError = (input, message) => {
    const wrapper = fieldOf(input);
    if (!wrapper) return;
    wrapper.classList.add("has-error");
    wrapper.classList.remove("is-ok");
    const slot = wrapper.querySelector("[data-error-text]");
    if (slot) slot.textContent = message;
  };

  const clearError = (input) => {
    const wrapper = fieldOf(input);
    if (wrapper) wrapper.classList.remove("has-error");
  };

  const clearErrors = (form) => {
    form.querySelectorAll(".field").forEach((f) => f.classList.remove("has-error", "is-ok"));
    form.querySelectorAll("[data-field]").forEach((f) => f.classList.remove("has-error", "is-ok"));
    form.querySelectorAll(".form-alert").forEach((a) => a.classList.remove("show"));
  };

  const alertBox = (form, message, type = "error") => {
    let box = form.querySelector(".form-alert");
    if (!box) {
      box = document.createElement("div");
      box.className = "form-alert";
      form.insertBefore(box, form.firstChild);
    }
    box.className = `form-alert form-alert--${type}`;
    box.innerHTML = `${PC.icon(type === "error" ? "circle-alert" : type === "success" ? "circle-check-big" : "info")}<span>${esc(message)}</span>`;
    box.classList.add("show");
    icons();
    return box;
  };

  const rules = {
    required: (v) => (v != null && String(v).trim() !== "" ? "" : "Ce champ est obligatoire."),
    email: (v) => (PC.util.isEmail(v) ? "" : "Adresse e-mail invalide (ex. nom@domaine.dz)."),
    phone: (v) => (PC.util.isPhone(v) ? "" : "Numéro invalide (ex. 0550 12 34 56)."),
    min: (n) => (v) => (String(v || "").trim().length >= n ? "" : `Minimum ${n} caractères.`),
    password: (v) => {
      if (!v) return "Le mot de passe est obligatoire.";
      if (String(v).length < 6) return "Le mot de passe doit contenir au moins 6 caractères.";
      return "";
    },
    match: (otherName, label) => (v, form) => {
      const other = form.elements[otherName];
      return other && other.value === v ? "" : `${label || "Les valeurs"} ne correspondent pas.`;
    },
    date: (v) => (v && !Number.isNaN(PC.util.parseISO(v).getTime()) ? "" : "Date invalide."),
    futureDate: (v) => (PC.util.daysBetween(new Date(), PC.util.parseISO(v)) >= 0 ? "" : "La date doit être aujourd'hui ou plus tard."),
    birthDate: (v) => {
      if (!v) return "La date de naissance est obligatoire.";
      const d = PC.util.parseISO(v);
      if (Number.isNaN(d.getTime()) || d > new Date()) return "Date de naissance invalide.";
      if (PC.util.daysBetween(d, new Date()) > 365 * 20) return "Vérifiez la date de naissance (enfant de 0 à 18 ans).";
      return "";
    }
  };

  function validate(form, schema) {
    clearErrors(form);
    const values = {};
    const errors = [];
    const seen = new Set();
    schema.forEach((rule) => {
      const input = form.elements[rule.name];
      if (!input) return;
      seen.add(rule.name);
      const value = (input.type === "checkbox" ? input.checked : input.value) || "";
      let error = "";
      if (rule.required && !String(value).trim()) {
        error = rule.message || "Ce champ est obligatoire.";
      } else if (rule.checks && (rule.required || String(value).trim())) {
        for (const check of rule.checks) {
          const msg = check(value, form);
          if (msg) { error = msg; break; }
        }
      }
      values[rule.name] = value;
      if (error) { setError(input, error); errors.push({ name: rule.name, message: error, input }); }
      else if (String(value).trim() && fieldOf(input)) fieldOf(input).classList.add("is-ok");
    });
    /* Champs HTML5 marqués obligatoires mais absents du schéma JS */
    Array.from(form.elements).forEach((input) => {
      if (!input.name || seen.has(input.name)) return;
      if (input.required && !String(input.value || "").trim()) {
        const message = "Ce champ est obligatoire.";
        setError(input, message);
        errors.push({ name: input.name, message, input });
      } else if (input.willValidate && !input.checkValidity() && String(input.value || "").trim()) {
        const message = input.validationMessage || "Valeur invalide.";
        setError(input, message);
        errors.push({ name: input.name, message, input });
      }
    });
    if (errors.length) {
      alertBox(form, errors.length === 1 ? errors[0].message : `Veuillez corriger ${errors.length} champ(s) du formulaire.`, "error");
      const first = errors[0].input;
      if (first) {
        try { first.focus({ preventScroll: false }); } catch (err) { /* ignore */ }
        if (typeof first.scrollIntoView === "function") first.scrollIntoView({ block: "center", behavior: "smooth" });
      }
    }
    return { ok: errors.length === 0, values, errors };
  }

  /* ---------------- Décorations ---------------- */
  const statusBadge = (status) => {
    const map = {
      pending: ["badge--warn", "clock", "En attente"],
      confirmed: ["badge--success", "circle-check-big", "Confirmé"],
      cancelled: ["badge--danger", "circle-x", "Annulé"],
      completed: ["badge--blue", "check-check", "Terminé"],
      active: ["badge--success", "shield-check", "Actif"],
      rejected: ["badge--danger", "shield-x", "Refusé"],
      open: ["badge--teal", "circle-dot", "Disponible"],
      booked: ["badge--warn", "lock", "Réservé"]
    };
    const [cls, icon, label] = map[status] || ["badge--blue", "info", status || "—"];
    return `<span class="badge ${cls}">${PC.icon(icon)}${esc(label)}</span>`;
  };

  const stars = (rating = 0, count = null, size = "sm") => {
    const full = Math.round(Number(rating) || 0);
    const iconsRow = Array.from({ length: 5 }, () => `<i data-lucide="star" class="ic ic-sm"></i>`).join("");
    return `<span class="stars-row ${size === "sm" ? "" : ""}" style="${'color:#f5a623'}" title="${(Number(rating) || 0).toFixed(1)} / 5">${iconsRow}</span>
      ${count != null ? `<small style="color:var(--muted);font-size:11px">${Number(rating || 0).toFixed(1)} · ${count} avis</small>` : ""}`;
  };

  const ratingStars = (rating = 0, count = null) => {
    const value = Number(rating) || 0;
    const filled = Math.round(value);
    const html = Array.from({ length: 5 }, (_, i) =>
      `<i data-lucide="star" style="width:13px;height:13px;${i < filled ? "fill:#fbbf24;stroke:#fbbf24" : "stroke:#d6dfeb;fill:transparent"}"></i>`
    ).join("");
    return `<span style="display:inline-flex;gap:1px;align-items:center;vertical-align:middle">${html}</span>
      <span style="font-size:11px;color:var(--muted);margin-left:5px">${value ? value.toFixed(1) : "Nouveau"}${count ? ` · ${count} avis` : ""}</span>`;
  };

  const emptyState = ({ icon = "search", title = "Aucun résultat", text = "", action = "" }) => `
    <div class="empty-state">
      <div class="empty-ic">${PC.icon(icon)}</div>
      <h3>${esc(title)}</h3>
      <p>${esc(text)}</p>
      ${action}
    </div>`;

  const avatar = (user, cls = "", img = "") => {
    const size = cls.split(" ").find(c => c.startsWith("avatar--")) || "";
    const label = user ? PC.util.initials(user.firstName || "", user.lastName || "") : "PC";
    const photo = img || (user && user.photo);
    return `<span class="avatar ${cls}">${photo ? `<img src="${esc(photo)}" alt="${esc(user ? `${user.firstName} ${user.lastName}` : "")}">` : esc(label)}</span>`;
  };

  const iconTile = (name, tone = "", cls = "") =>
    `<span class="kpi-icon ${tone} ${cls}">${PC.icon(name)}</span>`;

  /* ---------------- Copies / délégations globales ---------------- */
  document.addEventListener("click", async (e) => {
    const toggle = e.target.closest("[data-pw-toggle]");
    if (toggle) {
      const wrap = toggle.closest(".input-wrap");
      const input = wrap && wrap.querySelector("input");
      if (input) {
        const isPw = input.type === "password";
        input.type = isPw ? "text" : "password";
        toggle.innerHTML = PC.icon(isPw ? "eye-off" : "eye");
        toggle.setAttribute("aria-label", isPw ? "Masquer le mot de passe" : "Afficher le mot de passe");
        PC.icons();
      }
    }
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      const ok = await PC.util.copy(copyBtn.getAttribute("data-copy"));
      toast(ok ? "Copié dans le presse-papiers." : "Impossible de copier.", ok ? "success" : "error");
    }
  });

  document.addEventListener("input", (e) => {
    const input = e.target;
    if (input.matches("[data-pw]")) {
      const field = input.closest("[data-field]");
      const meter = field && field.querySelector("[data-pw-strength]");
      if (meter) meter.setAttribute("data-level", PC.util.passwordScore(input.value));
    }
    if (input.closest(".field.has-error")) clearError(input);
  });

  return { toast, open, close, closeAll, confirm, field, setError, clearError, clearErrors, alertBox, rules, validate, statusBadge, stars, ratingStars, emptyState, avatar, iconTile };
})();
