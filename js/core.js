/* ==========================================================================
   PediCare — core.js
   Espace de noms global, configuration et utilitaires partagés.
   ========================================================================== */
window.PC = window.PC || {};

PC.config = {
  appName: "PediCare",
  city: "Tiaret",
  country: "Algérie",
  demoPassword: "Pedicare2026", // identique au seed serveur (SEED_DEMO_PASSWORD)
  seedVersion: "2026.12.1",
  dbKey: "pedicare_db_v1",
  sessionKey: "pedicare_session_v1",
  phone: "+213 46 12 34 56",
  email: "contact@pedicare.dz",
  address: "Cité administrative, Tiaret 14000, Algérie",
  feeDefault: 1500,
  slotTimes: ["08:30", "09:00", "09:30", "10:00", "10:30", "11:00", "11:30", "13:30", "14:00", "14:30", "15:00", "15:30", "16:00", "16:30"],
  weekdays: ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"],
  weekdaysShort: ["Dim", "Lun", "Mar", "Mer", "Jeu", "Ven", "Sam"],
  districts: ["Centre-ville", "Hai Essalem", "Frenda Road", "Aïn Dheb", "Zaâroura", "Boulevard Mohamed V", "Quartier des 200 Logements", "Hai Kermane"],
  specialties: ["Pédiatrie générale", "Pédiatrie & suivi infantile", "Néonatologie", "Pédiatrie & allergies", "Pédiatrie & gastro-entérologie", "Pédiatrie & neurologie"],
  statusLabels: { pending: "En attente", confirmed: "Confirmé", cancelled: "Annulé", completed: "Terminé", active: "Actif", rejected: "Refusé", open: "Disponible", booked: "Réservé" },
  roleLabels: { parent: "Parent d'enfant", pediatre: "Pédiatre", secretaire: "Secrétaire", admin: "Administrateur", visitor: "Visiteur" },
  roleSpaces: { parent: "Espace parent", pediatre: "Espace pédiatre", secretaire: "Espace secrétaire", admin: "Espace administrateur" },
  bloodTypes: ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-", "Non renseigné"]
};

PC.util = (() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const esc = (value) =>
    String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");

  const uid = (prefix = "id") => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

  /* Hachage de démonstration (NON sécurisé) : aucun mot de passe en clair n'est stocké.
     Il ne s'agit pas d'une protection de production — voir README. */
  const hashPassword = (password) => {
    const input = `PediCare::${String(password)}`;
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < input.length; i++) {
      const c = input.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
      h2 = Math.imul(h2 + c, 0x85ebca6b) >>> 0;
      h2 = ((h2 << 13) | (h2 >>> 19)) >>> 0;
    }
    return `pc1$${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
  };
  const verifyPassword = (password, hash) => hashPassword(password) === hash;

  const normalize = (text) =>
    String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ").trim();

  const capitalize = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");
  const initials = (first = "", last = "") => `${(first[0] || "").toUpperCase()}${(last[0] || "").toUpperCase()}` || "PC";

  const pad = (n) => String(n).padStart(2, "0");
  const isoDate = (date = new Date()) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  const parseISO = (iso) => {
    if (iso instanceof Date) return new Date(iso.getTime());
    const [y, m, d] = String(iso).split("-").map(Number);
    return new Date(y, (m || 1) - 1, d || 1, 12, 0, 0);
  };
  const addDays = (date, days) => { const d = new Date(date.getTime()); d.setDate(d.getDate() + days); return d; };
  const startOfDay = (date = new Date()) => new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
  const daysBetween = (a, b) => Math.round((startOfDay(b) - startOfDay(a)) / 86400000);

  const MONTHS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const MONTHS_SHORT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  const formatDate = (value) => {
    const d = value instanceof Date ? value : parseISO(value);
    if (!d || Number.isNaN(d.getTime())) return "—";
    return `${d.getDate()} ${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  };
  const formatDateShort = (value) => {
    const d = value instanceof Date ? value : parseISO(value);
    if (!d || Number.isNaN(d.getTime())) return "—";
    return `${pad(d.getDate())} ${MONTHS_SHORT[d.getMonth()]}`;
  };
  const formatDateNumeric = (value) => {
    const d = value instanceof Date ? value : parseISO(value);
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  };
  const weekday = (value) => {
    const d = value instanceof Date ? value : parseISO(value);
    return PC.config.weekdays[d.getDay()];
  };
  const weekdayShort = (value) => {
    const d = value instanceof Date ? value : parseISO(value);
    return PC.config.weekdaysShort[d.getDay()];
  };
  const todayISO = () => isoDate(new Date());

  const relative = (isoDateTime) => {
    const then = new Date(isoDateTime).getTime();
    const diff = Date.now() - then;
    const min = Math.round(diff / 60000);
    if (min < 1) return "à l'instant";
    if (min < 60) return `il y a ${min} min`;
    const h = Math.round(min / 60);
    if (h < 24) return `il y a ${h} h`;
    const d = Math.round(h / 24);
    if (d === 1) return "hier";
    if (d < 30) return `il y a ${d} jours`;
    return formatDateShort(isoDateTime);
  };

  const ageFromBirth = (birthDate) => {
    if (!birthDate) return "—";
    const b = parseISO(birthDate);
    const now = new Date();
    let months = (now.getFullYear() - b.getFullYear()) * 12 + (now.getMonth() - b.getMonth());
    if (now.getDate() < b.getDate()) months -= 1;
    if (months < 0) return "—";
    if (months < 24) return `${months} mois`;
    const years = Math.floor(months / 12);
    return `${years} an${years > 1 ? "s" : ""}`;
  };

  const money = (amount) => `${Number(amount || 0).toLocaleString("fr-FR")} DA`;

  const initialsFromName = (name = "") => {
    const parts = String(name).replace(/^Dr\.?\s*/i, "").trim().split(/\s+/).filter(Boolean);
    return ((parts[0] || "P")[0] + ((parts[1] || "")[0] || "")).toUpperCase();
  };

  const debounce = (fn, delay = 220) => {
    let timer;
    return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), delay); };
  };

  const isEmail = (v) => /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(String(v || "").trim());
  /* Accepte 0550123456, 0550 12 34 56, 05.50.12.34.56, +213550123456… */
  const isPhone = (v) => {
    const digits = String(v || "").replace(/[\s.\-()]/g, "");
    return /^(?:\+213\d{9}|0\d{9})$/.test(digits);
  };

  const passwordScore = (pw) => {
    let score = 0;
    if (!pw) return 0;
    if (pw.length >= 6) score++;
    if (pw.length >= 10) score++;
    if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
    if (/\d/.test(pw) || /[^A-Za-z0-9]/.test(pw)) score++;
    return Math.min(score, 4);
  };

  const verificationCode = () => {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const pick = (n) => Array.from({ length: n }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    return `PC-${pick(4)}-${pick(4)}`;
  };

  const average = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0);
  const sortBy = (arr, key, dir = "asc") =>
    [...arr].sort((a, b) => (a[key] > b[key] ? 1 : a[key] < b[key] ? -1 : 0) * (dir === "asc" ? 1 : -1));

  const copy = async (text) => {
    try {
      if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select(); document.execCommand("copy"); ta.remove();
      return true;
    } catch (e) { return false; }
  };

  const downloadText = (filename, content, mime = "text/plain;charset=utf-8") => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  const param = (name) => new URLSearchParams(window.location.search).get(name);
  const hashParts = () => window.location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);

  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

  return {
    $, $$, esc, uid, hashPassword, verifyPassword, normalize, capitalize, initials, pad,
    isoDate, parseISO, addDays, startOfDay, daysBetween, formatDate, formatDateShort,
    formatDateNumeric, weekday, weekdayShort, todayISO, relative, ageFromBirth, money,
    initialsFromName, debounce, isEmail, isPhone, passwordScore, verificationCode,
    average, sortBy, copy, downloadText, param, hashParts, plural, MONTHS, MONTHS_SHORT
  };
})();

/* Rafraîchit les icônes Lucide si la librairie est disponible. */
PC.icons = () => {
  if (window.lucide && typeof window.lucide.createIcons === "function") {
    try { window.lucide.createIcons({ attrs: { "aria-hidden": "true" } }); } catch (e) { /* ignore */ }
  }
};

PC.icon = (name, cls = "ic") => `<i data-lucide="${name}" class="${cls}"></i>`;
