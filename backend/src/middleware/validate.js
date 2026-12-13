'use strict';

/**
 * Validation des entrées avec Zod. Le schéma nettoie et convertit les données ;
 * tout champ non déclaré est supprimé (jamais transmis à la base).
 */
const { unprocessable } = require('../lib/errors');

const formatIssues = (issues) => issues.map((issue) => ({
  field: issue.path.join('.') || '(corps)',
  message: issue.message,
}));

const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    return next(unprocessable('Certaines données saisies sont invalides.', formatIssues(result.error.issues)));
  }
  // Les objets validés remplacent l'entrée brute (champs inconnus supprimés).
  Object.defineProperty(req, source === 'body' ? 'body' : source, {
    value: result.data, writable: true, configurable: true, enumerable: true,
  });
  return next();
};

module.exports = { validate, formatIssues };
