'use strict';

/**
 * Montage des routes `/api/v1`.
 * Chaque route réaffirme ses droits : l'autorisation ne dépend jamais du
 * seul fait que le frontend ait masqué un bouton.
 */
const express = require('express');
const { z } = require('zod');

const { validate } = require('../middleware/validate');
const { requireAuth, requireRole } = require('../middleware/auth');
const { authLimiter, registerLimiter, bookingLimiter, writeLimiter } = require('../middleware/rateLimits');
const schemas = require('../validators/schemas');

const authCtrl = require('../controllers/auth.controller');
const appointmentCtrl = require('../controllers/appointment.controller');
const directoryCtrl = require('../controllers/directory.controller');
const userCtrl = require('../controllers/user.controller');
const planningCtrl = require('../controllers/planning.controller');
const adminCtrl = require('../controllers/admin.controller');
const meCtrl = require('../controllers/me.controller');

const router = express.Router();

/* --------------------------------- Santé -------------------------------- */
router.get('/health', (req, res) => {
  const { getPrisma } = require('../lib/db');
  getPrisma().$queryRaw`SELECT 1`
    .then(() => res.json({ status: 'ok', uptime: Math.round(process.uptime()), database: 'up' }))
    .catch(() => res.status(503).json({ status: 'degraded', uptime: Math.round(process.uptime()), database: 'down' }));
});

/* ------------------------------ Authentification ------------------------ */
router.post('/auth/login', authLimiter, validate(schemas.loginSchema), authCtrl.login);
router.post('/auth/logout', authCtrl.logout);
router.post('/auth/register', registerLimiter, validate(schemas.registerSchema), authCtrl.register);
router.get('/auth/me', requireAuth, authCtrl.me);
router.patch('/auth/me', requireAuth, writeLimiter, validate(schemas.profileSchema), authCtrl.updateProfile);
router.post('/auth/password', requireAuth, authLimiter, validate(schemas.passwordChangeSchema), authCtrl.changePassword);
router.post('/auth/contact-verification', requireAuth, authLimiter,
  validate(z.object({ channel: z.enum(['EMAIL', 'SMS']).optional() }).strict()), authCtrl.requestVerification);
router.post('/auth/contact-verification/confirm', requireAuth, authLimiter,
  validate(z.object({ code: z.string().regex(/^\d{6}$/, 'Code à 6 chiffres attendu.') }).strict()), authCtrl.confirmVerification);

/* -------------------------------- Annuaire ------------------------------ */
router.get('/pediatricians', validate(schemas.paginationSchema, 'query'), directoryCtrl.list);
router.get('/pediatricians/facets', directoryCtrl.facets);
router.get('/pediatricians/:id', directoryCtrl.detail);
router.get('/pediatricians/:id/agenda', directoryCtrl.agenda);
router.get('/pediatricians/:id/availability', directoryCtrl.availability);
router.get('/pediatricians/:id/evaluations', userCtrl.listDoctorEvaluations);

/* ------------------------------ Rendez-vous ----------------------------- */
router.get('/appointments', requireAuth, appointmentCtrl.list);
router.get('/appointments/day', requireRole('SECRETAIRE', 'PEDIATRE', 'ADMIN'), appointmentCtrl.dayAgenda);
router.get('/appointments/:id', requireAuth, appointmentCtrl.detail);
router.post('/appointments', requireAuth, bookingLimiter, validate(schemas.bookingSchema), appointmentCtrl.create);
router.patch('/appointments/:id/status', requireAuth, writeLimiter, validate(schemas.statusSchema), appointmentCtrl.changeStatus);
router.post('/appointments/:id/cancel', requireAuth, writeLimiter, validate(schemas.cancelSchema), appointmentCtrl.cancel);
router.patch('/appointments/:id/reschedule', requireAuth, bookingLimiter, validate(schemas.rescheduleSchema), appointmentCtrl.reschedule);
router.post('/appointments/:id/evaluation', requireRole('PARENT'), writeLimiter,
  validate(schemas.evaluationSchema), userCtrl.createEvaluation);

/* --------------------------------- Enfants ------------------------------ */
router.get('/children', requireRole('PARENT'), userCtrl.listChildren);
router.post('/children', requireRole('PARENT'), writeLimiter, validate(schemas.childSchema), userCtrl.createChild);
router.get('/children/:id', requireRole('PARENT'), userCtrl.getChild);
router.patch('/children/:id', requireRole('PARENT'), writeLimiter, validate(schemas.childUpdateSchema), userCtrl.updateChild);
router.delete('/children/:id', requireRole('PARENT'), writeLimiter, userCtrl.deleteChild);

/* ------------------------------- Planning ------------------------------- */
router.get('/planning/agenda', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), planningCtrl.agenda);
router.get('/planning/agenda/:doctorId', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), planningCtrl.agenda);
router.get('/planning/schedules', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), planningCtrl.schedules);
router.get('/planning/schedules/:doctorId', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), planningCtrl.schedules);
router.put('/planning/schedules/:weekday', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'),
  writeLimiter, validate(schemas.scheduleSchema), planningCtrl.updateSchedule);
router.put('/planning/schedules/:doctorId/:weekday', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'),
  writeLimiter, validate(schemas.scheduleSchema), planningCtrl.updateSchedule);
router.post('/planning/slots', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), writeLimiter,
  validate(schemas.slotSchema), planningCtrl.addSlot);
router.delete('/planning/slots/:slotId', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), writeLimiter, planningCtrl.removeSlot);
router.post('/planning/generate', requireRole('PEDIATRE', 'SECRETAIRE', 'ADMIN'), writeLimiter, planningCtrl.generate);

/* ------------------------------- Progression ----------------------------- */
router.get('/me/summary', requireAuth, meCtrl.summary);
router.get('/me/evaluations', requireRole('PARENT'), userCtrl.listMyEvaluations);
router.get('/patients', requireRole('PEDIATRE'), userCtrl.doctorPatients);
router.get('/patients/:id', requireRole('PEDIATRE'), userCtrl.doctorPatients);

/* ----------------------------- Notifications ---------------------------- */
router.get('/notifications', requireAuth, userCtrl.listNotifications);
router.get('/notifications/unread-count', requireAuth, userCtrl.unreadCount);
router.patch('/notifications/read-all', requireAuth, writeLimiter, userCtrl.markAllRead);
router.patch('/notifications/:id/read', requireAuth, writeLimiter, userCtrl.markRead);
router.delete('/notifications/:id', requireAuth, writeLimiter, userCtrl.deleteNotification);

/* ---------------------------------- Contact ------------------------------ */
router.post('/contact', registerLimiter, validate(schemas.contactSchema), userCtrl.submitContact);

/* ------------------------------ Administration --------------------------- */
router.get('/admin/dashboard', requireRole('ADMIN'), adminCtrl.dashboard);
router.get('/admin/users', requireRole('ADMIN'), adminCtrl.users);
router.get('/admin/pediatricians/pending', requireRole('ADMIN'), adminCtrl.pendingPediatricians);
router.post('/admin/pediatricians/:id/validate', requireRole('ADMIN'), writeLimiter,
  validate(schemas.validatePediatricianSchema), adminCtrl.validatePediatrician);
router.post('/admin/pediatricians/:id/reject', requireRole('ADMIN'), writeLimiter,
  validate(schemas.userStatusSchema), adminCtrl.rejectPediatrician);
router.post('/admin/users/:id/suspend', requireRole('ADMIN'), writeLimiter,
  validate(schemas.userStatusSchema), adminCtrl.suspendUser);
router.post('/admin/users/:id/reactivate', requireRole('ADMIN'), writeLimiter, adminCtrl.reactivateUser);
router.get('/admin/activity', requireRole('ADMIN'), adminCtrl.activity);
router.get('/admin/messages', requireRole('ADMIN'), userCtrl.listMessages);
router.get('/admin/messages/unread-count', requireRole('ADMIN'), userCtrl.messagesUnread);
router.patch('/admin/messages/:id/read', requireRole('ADMIN'), writeLimiter, userCtrl.readMessage);

module.exports = router;
