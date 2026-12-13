'use strict';

/** Enveloppe un contrôleur async et propage les rejets au middleware d'erreurs. */
const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Réponse paginée homogène. */
const paginate = (items, total, { page, pageSize }) => ({
  data: items,
  pagination: {
    page,
    pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
    hasNext: page * pageSize < total,
    hasPrevious: page > 1,
  },
});

module.exports = { asyncHandler, paginate };
