'use strict';

const { asyncHandler } = require('../utils/async');
const { DirectoryService } = require('../services/directory.service');
const { PlanningService } = require('../services/planning.service');

const directory = new DirectoryService();
const planning = new PlanningService();

const list = asyncHandler(async (req, res) => {
  const { page, pageSize, search, specialty, district, sort } = req.query;
  res.json(await directory.list({
    search, specialty, district, sort,
    page: Number(page) || 1,
    pageSize: Math.min(48, Number(pageSize) || 12),
  }));
});

const detail = asyncHandler(async (req, res) => {
  res.json({ data: await directory.getPublicProfile(req.params.id) });
});

const facets = asyncHandler(async (_req, res) => {
  res.json({ data: await directory.facets() });
});

const agenda = asyncHandler(async (req, res) => {
  const count = Math.min(21, Math.max(1, Number(req.query.days) || 7));
  const days = await directory.availability(planning, req.params.id, { count, from: req.query.from });
  res.json({ data: days });
});

const availability = asyncHandler(async (req, res) => {
  res.json({ data: await planning.availability(req.params.id, req.query.date) });
});

const updateOwnProfile = asyncHandler(async (req, res) => {
  res.json({ data: await directory.updateOwnProfile(req.user, req.body) });
});

module.exports = { list, detail, facets, agenda, availability, updateOwnProfile, directory };
