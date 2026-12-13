'use strict';

/**
 * Défense CSRF sans jeton, adaptée à une API à cookie SameSite=Lax :
 * toute requête mutante doit venir d'une origine autorisée (ou ne pas porter
 * d'en-tête Origin, cas des clients natifs et de curl en test).
 * Les cookies sont en plus SameSite=Lax + HttpOnly.
 */
const config = require('../config/env');
const { forbidden } = require('../lib/errors');

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

const sameOrigin = (req) => {
  const origin = req.get('origin');
  if (!origin) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  // Même hôte que la requête (utile quand le frontend est servi par Express)
  try {
    const { host } = new URL(origin);
    return host === req.get('host');
  } catch {
    return false;
  }
};

const originGuard = (req, _res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  if (!sameOrigin(req)) return next(forbidden('Origine de la requête non autorisée.'));
  return next();
};

module.exports = { originGuard, sameOrigin };
