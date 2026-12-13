'use strict';

/**
 * Génération des codes de vérification de rendez-vous.
 * Format repris du frontend : PC-XXXXXX (alphabet sans caractères ambigus).
 */
const crypto = require('node:crypto');

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

const randomString = (length) => {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) out += ALPHABET[bytes[i] % ALPHABET.length];
  return out;
};

const verificationCode = () => `PC-${randomString(6)}`;

/** Code numérique à 6 chiffres (vérification de contact). */
const numericCode = () => String(crypto.randomInt(100000, 1000000));

/** Jeton opaque (CSRF, idempotence). */
const token = (bytes = 32) => crypto.randomBytes(bytes).toString('hex');

const uuid = () => crypto.randomUUID();

module.exports = { verificationCode, numericCode, token, uuid, randomString };
