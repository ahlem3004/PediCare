'use strict';

const { asyncHandler } = require('../utils/async');
const { ChildService } = require('../services/child.service');
const { EvaluationService } = require('../services/evaluation.service');
const { NotificationService } = require('../services/notification.service');
const { ContactService } = require('../services/contact.service');

const children = new ChildService();
const evaluations = new EvaluationService();
const notifications = new NotificationService();
const contact = new ContactService();

/* ------------------------------- Enfants ------------------------------- */
const listChildren = asyncHandler(async (req, res) => {
  res.json({ data: await children.listFor(req.user.id) });
});

const getChild = asyncHandler(async (req, res) => {
  res.json({ data: await children.getFor(req.user.id, req.params.id) });
});

const createChild = asyncHandler(async (req, res) => {
  res.status(201).json({ data: await children.create(req.user.id, req.body) });
});

const updateChild = asyncHandler(async (req, res) => {
  res.json({ data: await children.update(req.user.id, req.params.id, req.body) });
});

const deleteChild = asyncHandler(async (req, res) => {
  await children.remove(req.user.id, req.params.id);
  res.status(204).end();
});

const doctorPatients = asyncHandler(async (req, res) => {
  res.json({ data: await children.listForDoctor(req.params.id) });
});

/* ----------------------------- Évaluations ----------------------------- */
const listDoctorEvaluations = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const pageSize = Math.min(50, Number(req.query.pageSize) || 20);
  res.json(await evaluations.listForDoctor(req.params.id, { page, pageSize }));
});

const createEvaluation = asyncHandler(async (req, res) => {
  const evaluation = await evaluations.createForParent(req.user, req.params.appointmentId, req.body);
  res.status(201).json({ data: evaluation });
});

const listMyEvaluations = asyncHandler(async (req, res) => {
  res.json({ data: await evaluations.listForParent(req.user) });
});

/* ---------------------------- Notifications ---------------------------- */
const listNotifications = asyncHandler(async (req, res) => {
  const page = Number(req.query.page) || 1;
  const pageSize = Math.min(50, Number(req.query.pageSize) || 20);
  const result = await notifications.list(req.user.id, {
    skip: (page - 1) * pageSize,
    take: pageSize,
    unreadOnly: req.query.unread === 'true',
  });
  res.json({
    data: result.items,
    meta: {
      total: result.total,
      unread: result.unread,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(result.total / pageSize)),
    },
  });
});

const unreadCount = asyncHandler(async (req, res) => {
  res.json({ data: { unread: await notifications.unreadCount(req.user.id) } });
});

const markRead = asyncHandler(async (req, res) => {
  const record = await notifications.markRead(req.user.id, req.params.id);
  if (!record) {
    const { notFound } = require('../lib/errors');
    throw notFound('Notification introuvable.');
  }
  res.json({ data: record });
});

const markAllRead = asyncHandler(async (req, res) => {
  const count = await notifications.markAllRead(req.user.id);
  res.json({ data: { updated: count } });
});

const deleteNotification = asyncHandler(async (req, res) => {
  const removed = await notifications.remove(req.user.id, req.params.id);
  if (!removed) {
    const { notFound } = require('../lib/errors');
    throw notFound('Notification introuvable.');
  }
  res.status(204).end();
});

/* -------------------------------- Contact ------------------------------ */
const submitContact = asyncHandler(async (req, res) => {
  const result = await contact.submit(req.body, req.user?.id || null);
  res.status(201).json({ data: result });
});

const listMessages = asyncHandler(async (req, res) => {
  res.json(await contact.list({
    page: Number(req.query.page) || 1,
    pageSize: Math.min(50, Number(req.query.pageSize) || 20),
    unreadOnly: req.query.unread === 'true',
  }));
});

const readMessage = asyncHandler(async (req, res) => {
  res.json({ data: await contact.markRead(req.params.id) });
});

const messagesUnread = asyncHandler(async (_req, res) => {
  res.json({ data: { unread: await contact.unreadCount() } });
});

module.exports = {
  listChildren, getChild, createChild, updateChild, deleteChild, doctorPatients,
  listDoctorEvaluations, createEvaluation, listMyEvaluations,
  listNotifications, unreadCount, markRead, markAllRead, deleteNotification,
  submitContact, listMessages, readMessage, messagesUnread,
};
