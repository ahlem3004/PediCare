'use strict';

/**
 * Vérification de contact (ContactVerifier du diagramme).
 *
 * Aucun fournisseur e-mail/SMS n'est configuré : le code est généré et
 * conservé côté serveur, mais il n'est **pas** expédié. L'API le dit
 * explicitement (`delivery: 'manual'`) au lieu de prétendre à un envoi réel.
 * En développement uniquement, le code est renvoyé pour permettre la démo.
 */
const config = require('../config/env');
const { numericCode } = require('../lib/codes');
const { badRequest, notFound } = require('../lib/errors');

const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

class VerificationService {
  constructor() {
    /** userId → { code, channel, expiresAt, attempts } */
    this.challenges = new Map();
  }

  issue(userId, channel = 'EMAIL') {
    const normalized = String(channel).toUpperCase();
    if (!['EMAIL', 'SMS'].includes(normalized)) throw badRequest('Canal de vérification inconnu.');
    const code = numericCode();
    this.challenges.set(userId, {
      code,
      channel: normalized,
      expiresAt: Date.now() + CHALLENGE_TTL_MS,
      attempts: 0,
    });
    return {
      channel: normalized,
      delivery: 'manual', // pas de fournisseur réel configuré
      message: 'Un code de vérification a été généré. Aucun e-mail ni SMS n’a été envoyé (démonstration).',
      expiresIn: CHALLENGE_TTL_MS / 1000,
      ...(config.isProduction ? {} : { devCode: code }),
    };
  }

  verify(userId, code) {
    const challenge = this.challenges.get(userId);
    if (!challenge) throw notFound('Aucune vérification en cours. Demandez un nouveau code.');
    if (Date.now() > challenge.expiresAt) {
      this.challenges.delete(userId);
      throw badRequest('Le code a expiré. Demandez un nouveau code.');
    }
    challenge.attempts += 1;
    if (challenge.attempts > MAX_ATTEMPTS) {
      this.challenges.delete(userId);
      throw badRequest('Trop de tentatives. Demandez un nouveau code.');
    }
    if (String(code) !== challenge.code) throw badRequest('Code de vérification incorrect.');
    this.challenges.delete(userId);
    return { verified: true, channel: challenge.channel };
  }

  clear() { this.challenges.clear(); }
}

module.exports = { VerificationService };
