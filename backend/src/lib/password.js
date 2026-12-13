'use strict';

/**
 * Hachage des mots de passe : bcryptjs (pur JavaScript, aucune compilation
 * native — installation reproductible sur Kali).
 */
const bcrypt = require('bcryptjs');
const config = require('../config/env');

const ROUNDS = config.bcryptRounds;

const hashPassword = async (plain) => {
  if (typeof plain !== 'string' || plain.length === 0) throw new Error('Mot de passe manquant.');
  return bcrypt.hash(plain, ROUNDS);
};

/** Vérification à temps constant ; retourne false au lieu de lever. */
const verifyPassword = async (plain, hash) => {
  if (typeof plain !== 'string' || typeof hash !== 'string' || !hash) return false;
  try {
    return await bcrypt.compare(plain, hash);
  } catch {
    return false;
  }
};

/**
 * Politique de robustesse : 8 caractères minimum, une lettre et un chiffre.
 * Volontairement réaliste (pas de règle absurde) mais suffisante pour la démo.
 */
const PASSWORD_POLICY = {
  min: 8,
  max: 72,
  test: (value) => typeof value === 'string'
    && value.length >= 8
    && value.length <= 72
    && /[A-Za-zÀ-ÿ]/.test(value)
    && /\d/.test(value),
  message: 'Le mot de passe doit contenir au moins 8 caractères, dont une lettre et un chiffre.',
};

/**
 * Empreinte courte du hachage stocké. Conservée dans la session : si le mot de
 * passe change (ou est réinitialisé), l'empreinte ne correspond plus et la
 * session devient invalide. Cela fonctionne quel que soit le magasin de
 * sessions (mémoire en test, PostgreSQL en production).
 */
const credentialFingerprint = (passwordHash) => {
  if (typeof passwordHash !== 'string' || !passwordHash) return '';
  const crypto = require('node:crypto');
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 32);
};

module.exports = { hashPassword, verifyPassword, credentialFingerprint, PASSWORD_POLICY };
