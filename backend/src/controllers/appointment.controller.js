'use strict';

const { asyncHandler } = require('../utils/async');
const { AppointmentService } = require('../services/appointment.service');

const appointments = new AppointmentService();

const list = asyncHandler(async (req, res) => {
  const result = await appointments.list(req.user, req.query);
  res.json(result);
});

const detail = asyncHandler(async (req, res) => {
  res.json({ data: await appointments.getById(req.user, req.params.id) });
});

const create = asyncHandler(async (req, res) => {
  const appointment = await appointments.book(req.user, req.body);
  res.status(201).json({ data: appointment });
});

const cancel = asyncHandler(async (req, res) => {
  const appointment = await appointments.cancel(req.user, req.params.id, req.body?.reason);
  res.json({ data: appointment });
});

const reschedule = asyncHandler(async (req, res) => {
  const appointment = await appointments.reschedule(req.user, req.params.id, req.body);
  res.json({ data: appointment });
});

const changeStatus = asyncHandler(async (req, res) => {
  const appointment = await appointments.changeStatus(req.user, req.params.id, req.body.status, {
    reason: req.body.reason,
  });
  res.json({ data: appointment });
});

const dayAgenda = asyncHandler(async (req, res) => {
  res.json(await appointments.dayAgenda(req.user, req.query.date));
});

module.exports = {
  list, detail, create, cancel, reschedule, changeStatus, dayAgenda, appointments,
};
