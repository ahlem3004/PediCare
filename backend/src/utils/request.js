'use strict';

/** Identifiant de requête pour corréler journaux et réponses d'erreur. */
const crypto = require('node:crypto');

const requestId = (req, res, next) => {
  req.id = req.get('x-request-id') || crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};

/** Extrait la pagination des paramètres de requête, avec bornes sûres. */
const parsePagination = (query = {}, { defaultSize = 20, maxSize = 100 } = {}) => {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const rawSize = Number.parseInt(query.pageSize, 10) || defaultSize;
  const pageSize = Math.min(maxSize, Math.max(1, rawSize));
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};

/** Noms de champs autorisés pour le tri (liste blanche stricte). */
const parseSort = (query = {}, allowed = {}, fallback = { field: 'createdAt', order: 'desc' }) => {
  const field = allowed[query.sort] || fallback.field;
  const order = String(query.order || fallback.order).toLowerCase() === 'asc' ? 'asc' : 'desc';
  return { [field]: order };
};

module.exports = { requestId, parsePagination, parseSort };
