'use strict';

const { asyncHandler } = require('../utils/async');
const { AdminService } = require('../services/admin.service');

const admin = new AdminService();

const clientIp = (req) => req.ip || req.socket?.remoteAddress || null;

const dashboard = asyncHandler(async (_req, res) => {
  res.json({ data: await admin.dashboard() });
});

const users = asyncHandler(async (req, res) => {
  res.json(await admin.listUsers({
    role: req.query.role,
    status: req.query.status,
    search: req.query.search,
    page: Number(req.query.page) || 1,
    pageSize: Math.min(100, Number(req.query.pageSize) || 20),
  }));
});

const pendingPediatricians = asyncHandler(async (req, res) => {
  res.json(await admin.pendingPediatricians({
    page: Number(req.query.page) || 1,
    pageSize: Math.min(50, Number(req.query.pageSize) || 20),
  }));
});

const validatePediatrician = asyncHandler(async (req, res) => {
  const result = await admin.validatePediatrician(req.user, req.params.id, req.body, clientIp(req));
  res.json({ data: result });
});

const rejectPediatrician = asyncHandler(async (req, res) => {
  await admin.rejectPediatrician(req.user, req.params.id, req.body, clientIp(req));
  res.json({ data: { rejected: true } });
});

const suspendUser = asyncHandler(async (req, res) => {
  await admin.suspendUser(req.user, req.params.id, req.body, clientIp(req));
  res.json({ data: { suspended: true } });
});

const reactivateUser = asyncHandler(async (req, res) => {
  await admin.reactivateUser(req.user, req.params.id, clientIp(req));
  res.json({ data: { reactivated: true } });
});

const activity = asyncHandler(async (req, res) => {
  res.json(await admin.activityLogs({
    page: Number(req.query.page) || 1,
    pageSize: Math.min(100, Number(req.query.pageSize) || 30),
  }));
});

module.exports = {
  dashboard, users, pendingPediatricians, validatePediatrician,
  rejectPediatrician, suspendUser, reactivateUser, activity, admin,
};
