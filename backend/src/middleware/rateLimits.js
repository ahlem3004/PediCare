'use strict';

/**
 * Limitation de débit. En test, les limites sont désactivées sauf indication
 * contraire (variable LIMIT_STRATEGY), afin de ne pas fausser les assertions.
 */
const rateLimit = require('express-rate-limit');
const config = require('../config/env');

const skip = () => config.isTest && process.env.ENABLE_RATE_LIMIT !== 'true';

const message = (text) => ({
  error: { code: 'TOO_MANY_REQUESTS', message: text },
});

/** Connexion / inscription : protection anti-force brute. */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Trop de tentatives de connexion. Réessayez dans quelques minutes.'),
});

/** Création de compte : plus strict. */
const registerLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Trop de créations de compte. Réessayez plus tard.'),
});

/** Réservation : évite le spam de créneaux. */
const bookingLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Trop de demandes de réservation. Patientez une minute.'),
});

/** Écriture générique. */
const writeLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip,
  message: message('Trop de requêtes. Patientez une minute.'),
});

module.exports = { authLimiter, registerLimiter, bookingLimiter, writeLimiter };
