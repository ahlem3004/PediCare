'use strict';

/**
 * Utilitaires de temps. Le métier raisonne en date locale du cabinet
 * (Africa/Algiers) et stocke des colonnes DATE sans fuseau : la conversion est
 * donc faite explicitement pour éviter tout décalage d'un jour en UTC.
 */
const config = require('../config/env');

const LOCALE = 'fr-DZ';
const TIMEZONE = config.timezone;

const dateFormatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: TIMEZONE, year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Retourne { year, month, day } de la date locale du cabinet. */
const zonedParts = (date = new Date()) => {
  const parts = Object.fromEntries(dateFormatter.formatToParts(date)
    .filter((part) => part.type !== 'literal')
    .map((part) => [part.type, part.value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
};

/** AAAA-MM-JJ (date locale du cabinet). */
const toISODate = (date = new Date()) => {
  const { year, month, day } = zonedParts(date);
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
};

/** « Aujourd'hui » à minuit UTC, utilisable pour une colonne DATE. */
const todayAsDate = () => new Date(`${toISODate(new Date())}T00:00:00.000Z`);

/** Convertit AAAA-MM-JJ en Date UTC à minuit (valeur de colonne DATE). */
const isoToDate = (iso) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso))) return null;
  const date = new Date(`${iso}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
};

/** Convertit une colonne DATE (Date UTC) en AAAA-MM-JJ. */
const dateToISO = (date) => (date instanceof Date ? date.toISOString().slice(0, 10) : String(date).slice(0, 10));

const addDaysISO = (iso, days) => {
  const date = isoToDate(iso);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Jour de la semaine 0 = dimanche … 6 = samedi, en date locale. */
const weekdayOfISO = (iso) => isoToDate(iso).getUTCDay();

const isValidISODate = (iso) => isoToDate(iso) !== null;

const isValidISOTime = (time) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(time));

/** Compare deux dates ISO (AAAA-MM-JJ) : négatif si a < b. */
const compareISO = (a, b) => String(a).localeCompare(String(b));

/** « lundi 15 décembre 2026 » — formatage français sans dépendance. */
const MONTHS = [
  'janvier', 'février', 'mars', 'avril', 'mai', 'juin',
  'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre',
];
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const WEEKDAYS_SHORT = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

const formatLongFR = (iso) => {
  const date = isoToDate(iso);
  if (!date) return String(iso);
  return `${WEEKDAYS[date.getUTCDay()]} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
};

const formatShortFR = (iso) => {
  const date = isoToDate(iso);
  if (!date) return String(iso);
  return `${String(date.getUTCDate()).padStart(2, '0')}/${String(date.getUTCMonth() + 1).padStart(2, '0')}/${date.getUTCFullYear()}`;
};

/** Horodatage local « 15/12/2026 à 09:30 » pour les notifications. */
const formatStampFR = (isoDate, time) => `${formatShortFR(isoDate)} à ${time}`;

module.exports = {
  LOCALE,
  TIMEZONE,
  WEEKDAYS,
  WEEKDAYS_SHORT,
  MONTHS,
  zonedParts,
  toISODate,
  todayAsDate,
  isoToDate,
  dateToISO,
  addDaysISO,
  weekdayOfISO,
  isValidISODate,
  isValidISOTime,
  compareISO,
  formatLongFR,
  formatShortFR,
  formatStampFR,
};
