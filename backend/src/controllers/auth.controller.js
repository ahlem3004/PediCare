'use strict';

const { asyncHandler } = require('../utils/async');
const { AuthService } = require('../services/auth.service');
const { unauthorized } = require('../lib/errors');
const logger = require('../lib/logger');

const authService = new AuthService();

/** Régénère la session à la connexion (anti-fixation de session). */
const startSession = (req, user) => new Promise((resolve, reject) => {
  req.session.regenerate((error) => {
    if (error) return reject(error);
    req.session.userId = user.id;
    req.session.role = user.role;
    req.session.authenticatedAt = new Date().toISOString();
    return req.session.save((saveError) => (saveError ? reject(saveError) : resolve()));
  });
});

const login = asyncHandler(async (req, res) => {
  const user = await authService.login(req.body);
  await startSession(req, user);
  logger.info('session.started', { userId: user.id, role: user.role });
  res.status(200).json({ data: { user } });
});

const logout = asyncHandler(async (req, res) => {
  if (!req.session) return res.status(204).end();
  return new Promise((resolve) => {
    req.session.destroy(() => {
      res.clearCookie('pedicare.sid');
      resolve(res.status(204).end());
    });
  });
});

const register = asyncHandler(async (req, res) => {
  const { role } = req.body;
  const user = await authService.register(req.body);
  // Un parent est connecté immédiatement ; un pédiatre doit être validé.
  if (role === 'parent') await startSession(req, user);
  res.status(201).json({ data: { user, requiresValidation: role === 'pediatre' } });
});

const me = asyncHandler(async (req, res) => {
  if (!req.user) throw unauthorized();
  const profile = await authService.profile(req.user.id);
  res.json({ data: { user: profile } });
});

const updateProfile = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.user.id, req.body);
  res.json({ data: { user } });
});

const changePassword = asyncHandler(async (req, res) => {
  await authService.changePassword(req.user.id, req.body);
  // Déconnexion des autres sessions après changement de mot de passe.
  res.json({ data: { updated: true } });
});

const requestVerification = asyncHandler(async (req, res) => {
  const result = await authService.requestContactVerification(req.user.id, req.body.channel || 'EMAIL');
  res.status(201).json({ data: result });
});

const confirmVerification = asyncHandler(async (req, res) => {
  const result = await authService.confirmContactVerification(req.user.id, req.body.code);
  res.json({ data: result });
});

module.exports = {
  login,
  logout,
  register,
  me,
  updateProfile,
  changePassword,
  requestVerification,
  confirmVerification,
  authService,
};
