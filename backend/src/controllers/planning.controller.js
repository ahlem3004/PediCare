'use strict';

const { asyncHandler } = require('../utils/async');
const { PlanningService } = require('../services/planning.service');

const planning = new PlanningService();

/**
 * Résout le cabinet ciblé : identifiant explicite, sinon cabinet de l'acteur.
 * Pour une secrétaire, son propre `id` n'est pas celui du cabinet : on le
 * résout côté serveur via son profil (jamais depuis un paramètre client).
 */
const resolveDoctorId = async (req) => {
  if (req.params.doctorId) return planning.assertDoctorAccess(req.user, req.params.doctorId);
  const scopeId = await planning.assertDoctorAccess(req.user, null);
  return scopeId;
};

/** Agenda d'un cabinet — accessible à son pédiatre, sa secrétaire et l'admin. */
const agenda = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  const days = Math.min(21, Math.max(1, Number(req.query.days) || 7));
  res.json({ data: await planning.agenda(doctorId, { count: days, fromDate: req.query.from }) });
});

const schedules = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  res.json({ data: await planning.schedulesFor(doctorId) });
});

const updateSchedule = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  const result = await planning.updateScheduleDay(doctorId, req.params.weekday, req.body);
  res.json({ data: result });
});

const addSlot = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  res.status(201).json({ data: await planning.addSlot(doctorId, req.body) });
});

const removeSlot = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  await planning.removeSlot(doctorId, req.params.slotId);
  res.status(204).end();
});

const generate = asyncHandler(async (req, res) => {
  const doctorId = await resolveDoctorId(req);
  const created = await planning.generateSlots(doctorId, Math.min(21, Math.max(1, Number(req.body?.days) || 21)));
  res.json({ data: { created } });
});

module.exports = { agenda, schedules, updateSchedule, addSlot, removeSlot, generate, planning };
