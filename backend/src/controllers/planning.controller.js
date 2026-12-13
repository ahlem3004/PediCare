'use strict';

const { asyncHandler } = require('../utils/async');
const { PlanningService } = require('../services/planning.service');

const planning = new PlanningService();

/** Agenda d'un cabinet — accessible à son pédiatre, sa secrétaire et l'admin. */
const agenda = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  const days = Math.min(21, Math.max(1, Number(req.query.days) || 7));
  res.json({ data: await planning.agenda(doctorId, { count: days, fromDate: req.query.from }) });
});

const schedules = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  res.json({ data: await planning.schedulesFor(doctorId) });
});

const updateSchedule = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  const result = await planning.updateScheduleDay(doctorId, req.params.weekday, req.body);
  res.json({ data: result });
});

const addSlot = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  res.status(201).json({ data: await planning.addSlot(doctorId, req.body) });
});

const removeSlot = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  await planning.removeSlot(doctorId, req.params.slotId);
  res.status(204).end();
});

const generate = asyncHandler(async (req, res) => {
  const doctorId = await planning.assertDoctorAccess(req.user, req.params.doctorId || req.user.id);
  const created = await planning.generateSlots(doctorId, Math.min(21, Math.max(1, Number(req.body?.days) || 21)));
  res.json({ data: { created } });
});

module.exports = { agenda, schedules, updateSchedule, addSlot, removeSlot, generate, planning };
