'use strict';

/**
 * Hiérarchie d'erreurs applicatives + gestionnaire centralisé.
 * Toutes les réponses d'erreur suivent la même enveloppe JSON :
 *   { error: { code, message, details? }, requestId }
 */
class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.expose = true;
  }
}

const badRequest = (message = 'Requête invalide.', details = null) => new AppError(400, 'BAD_REQUEST', message, details);
const unauthorized = (message = 'Authentification requise.') => new AppError(401, 'UNAUTHENTICATED', message);
const invalidCredentials = (message = 'E-mail ou mot de passe incorrect.') => new AppError(401, 'INVALID_CREDENTIALS', message);
const forbidden = (message = "Vous n'avez pas les droits requis pour cette action.") => new AppError(403, 'FORBIDDEN', message);
const notFound = (message = 'Ressource introuvable.') => new AppError(404, 'NOT_FOUND', message);
const conflict = (message = 'Conflit avec l\'état actuel de la ressource.', details = null) => new AppError(409, 'CONFLICT', message, details);
const unprocessable = (message = 'Données invalides.', details = null) => new AppError(422, 'VALIDATION_ERROR', message, details);
const tooManyRequests = (message = 'Trop de tentatives. Réessayez plus tard.') => new AppError(429, 'TOO_MANY_REQUESTS', message);
const internal = (message = 'Erreur interne du serveur.') => new AppError(500, 'INTERNAL_ERROR', message);

/** Erreurs PostgreSQL que l'on sait traduire en réponses métier explicites. */
const PG = {
  uniqueViolation: '23505',
  foreignKeyViolation: '23503',
  checkViolation: '23514',
  notNullViolation: '23502',
  excludedByTrigger: 'P0001',
};

const CONSTRAINTS = {
  appointments_active_doctor_slot_key: () => conflict("Ce créneau vient d'être réservé par un autre patient.", { reason: 'SLOT_TAKEN' }),
  appointments_slot_id_key: () => conflict('Ce créneau est déjà occupé.', { reason: 'SLOT_TAKEN' }),
  users_email_key: () => conflict('Un compte existe déjà avec cette adresse e-mail.', { reason: 'EMAIL_TAKEN' }),
  slot_doctor_date_time_key: () => conflict('Ce créneau existe déjà pour cette date.'),
  schedules_pediatrician_user_id_weekday_key: () => conflict('Un horaire existe déjà pour ce jour.'),
  evaluations_appointment_id_key: () => conflict('Une évaluation a déjà été déposée pour ce rendez-vous.'),
  appointments_code_key: () => conflict('Code de vérification déjà utilisé, relancez la réservation.'),
};

/**
 * Traduit une erreur inconnue (Prisma, PostgreSQL, Zod…) en AppError exposable.
 */
const normalizeError = (error) => {
  if (error instanceof AppError) return error;

  // Erreurs Prisma connues
  if (error && typeof error.code === 'string' && error.code.startsWith('P')) {
    if (error.code === 'P2002') {
      const target = Array.isArray(error.meta?.target) ? error.meta.target.join(',') : String(error.meta?.target || '');
      return conflict('Cette valeur est déjà utilisée.', { target });
    }
    if (error.code === 'P2003') return conflict('Référence inexistante : une donnée liée est introuvable.');
    if (error.code === 'P2025') return notFound('Élément introuvable ou déjà supprimé.');
    if (error.code === 'P2034') return conflict('Conflit de concurrence : relancez l\'opération.');
  }

  // Erreurs PostgreSQL remontées par le driver pg
  const pgCode = error?.code || error?.cause?.code;
  const constraint = error?.constraint || error?.cause?.constraint
    || (typeof error?.message === 'string' ? Object.keys(CONSTRAINTS).find((key) => error.message.includes(key)) : null);

  if (constraint && CONSTRAINTS[constraint]) return CONSTRAINTS[constraint]();

  if (pgCode === PG.uniqueViolation) return conflict('Cette valeur est déjà utilisée.');
  if (pgCode === PG.foreignKeyViolation) return conflict('Référence inexistante : une donnée liée est introuvable.');
  if (pgCode === PG.checkViolation) return unprocessable('Une contrainte de données empêche cette opération.');
  if (pgCode === PG.excludedByTrigger) return unprocessable('Opération refusée par une règle d\'intégrité.');

  return error;
};

/** Middleware Express final : aucune fuite de stack ni de détail interne. */
const errorHandler = (logger) => (error, req, res, _next) => {
  const normalized = normalizeError(error);

  if (!(normalized instanceof AppError)) {
    logger.error('unhandled_error', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl,
      message: error?.message,
      stack: error?.stack?.split('\n').slice(0, 4).join(' | '),
    });
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Erreur interne du serveur.' },
      requestId: req.id,
    });
  }

  if (normalized.status >= 500) {
    logger.error('app_error', { requestId: req.id, code: normalized.code, message: normalized.message });
  } else if (normalized.status !== 401) {
    logger.warn('client_error', {
      requestId: req.id, code: normalized.code, status: normalized.status, path: req.originalUrl,
    });
  }

  return res.status(normalized.status).json({
    error: {
      code: normalized.code,
      message: normalized.message,
      ...(normalized.details ? { details: normalized.details } : {}),
    },
    requestId: req.id,
  });
};

module.exports = {
  AppError,
  badRequest,
  unauthorized,
  invalidCredentials,
  forbidden,
  notFound,
  conflict,
  unprocessable,
  tooManyRequests,
  internal,
  normalizeError,
  errorHandler,
};
