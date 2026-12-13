'use strict';

/**
 * Schémas de validation (Zod). Chaque schéma refuse tout champ non déclaré :
 * un client ne peut pas injecter `role`, `status`, `passwordHash` ou `fee`.
 */
const { z } = require('zod');
const { PASSWORD_POLICY } = require('../lib/password');

const trimmed = (max) => z.string().trim().min(1, 'Champ obligatoire.').max(max);
const optionalText = (max) => z.string().trim().max(max).optional().nullish().transform((value) => value ?? undefined);

const email = z.string().trim().toLowerCase().email('Adresse e-mail invalide.').max(160);

const password = z.string()
  .min(PASSWORD_POLICY.min, PASSWORD_POLICY.message)
  .max(PASSWORD_POLICY.max, 'Mot de passe trop long (72 caractères maximum).')
  .regex(/[A-Za-zÀ-ÿ]/, PASSWORD_POLICY.message)
  .regex(/\d/, PASSWORD_POLICY.message);

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ.')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Date invalide.');

const isoTime = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Heure attendue au format HH:MM.');

const loginSchema = z.object({
  email,
  password: z.string().min(1, 'Mot de passe requis.').max(200),
}).strict();

const parentRegistration = z.object({
  firstName: trimmed(80),
  lastName: trimmed(80),
  email,
  password,
  phone: optionalText(32),
  address: optionalText(180),
  emergencyTel: optionalText(32),
  acceptTerms: z.boolean().optional(),
}).strict();

const pediatricianRegistration = z.object({
  firstName: trimmed(80),
  lastName: trimmed(80),
  email,
  password,
  phone: z.string().trim().min(9, 'Numéro de téléphone requis.').max(32),
  address: optionalText(180),
  specialty: trimmed(120),
  clinic: trimmed(180),
  district: trimmed(120),
  experience: z.coerce.number().int().min(0).max(70),
  fee: z.coerce.number().int().min(0).max(100000),
  inas: optionalText(40),
  hours: optionalText(80),
  bio: optionalText(2000),
  languages: z.array(z.string().trim().max(40)).max(10).optional(),
  shift: z.enum(['morning', 'afternoon', 'mixed']).optional(),
  acceptTerms: z.boolean().optional(),
}).strict();

const secretaryRegistration = z.object({
  firstName: trimmed(80),
  lastName: trimmed(80),
  email,
  password,
  phone: z.string().trim().min(9, 'Numéro de téléphone requis.').max(32),
  address: optionalText(180),
  pediatricianId: z.string().uuid().optional().nullish(),
  acceptTerms: z.boolean().optional(),
}).strict();

const registerSchema = z.discriminatedUnion('role', [
  parentRegistration.extend({ role: z.literal('parent') }),
  pediatricianRegistration.extend({ role: z.literal('pediatre') }),
  secretaryRegistration.extend({ role: z.literal('secretaire') }),
]);

const profileSchema = z.object({
  firstName: optionalText(80),
  lastName: optionalText(80),
  phone: optionalText(32),
  address: optionalText(180),
  photo: optionalText(255),
  notifyEmail: z.boolean().optional(),
  notifySms: z.boolean().optional(),
}).strict().refine((value) => Object.keys(value).length > 0, 'Aucune modification fournie.');

const passwordChangeSchema = z.object({
  currentPassword: z.string().min(1, 'Mot de passe actuel requis.').max(200),
  newPassword: password,
}).strict();

const childSchema = z.object({
  firstName: trimmed(80),
  lastName: trimmed(80),
  birthDate: isoDate,
  sex: z.enum(['M', 'F']),
  weight: z.union([z.string().max(20), z.number().positive().max(150)]).optional().nullish(),
  bloodType: optionalText(4),
  notes: optionalText(2000),
}).strict();

const childUpdateSchema = childSchema.partial().strict();

const bookingSchema = z.object({
  pediatreId: z.string().uuid('Identifiant de pédiatre invalide.'),
  date: isoDate,
  heure: isoTime,
  motif: z.string().trim().max(180).optional(),
  enfantId: z.string().uuid().optional().nullish(),
  // Champs utilisés uniquement pour une réservation par le cabinet :
  childName: optionalText(160),
  parentName: optionalText(160),
  phone: optionalText(32),
  status: z.enum(['PENDING', 'CONFIRMED']).optional(),
}).strict();

const rescheduleSchema = z.object({
  date: isoDate,
  heure: isoTime,
}).strict();

const statusSchema = z.object({
  status: z.enum(['CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW', 'PENDING']),
  reason: optionalText(180),
}).strict();

const cancelSchema = z.object({
  reason: optionalText(180),
}).strict();

const evaluationSchema = z.object({
  note: z.coerce.number().int().min(1, 'Note entre 1 et 5.').max(5, 'Note entre 1 et 5.'),
  commentaire: z.string().trim().max(2000).optional(),
}).strict();

const contactSchema = z.object({
  name: trimmed(140),
  email,
  subject: trimmed(180),
  message: z.string().trim().min(10, 'Message trop court (10 caractères minimum).').max(4000),
}).strict();

const slotSchema = z.object({
  date: isoDate,
  time: isoTime,
}).strict();

const scheduleSchema = z.object({
  isOpen: z.boolean(),
  slots: z.array(isoTime).max(40).optional().default([]),
}).strict();

const userStatusSchema = z.object({
  reason: optionalText(180),
}).strict();

const validatePediatricianSchema = z.object({
  fee: z.coerce.number().int().min(0).max(100000).optional(),
}).strict();

const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  search: z.string().trim().max(120).optional(),
  status: z.string().max(120).optional(),
  role: z.enum(['PARENT', 'PEDIATRE', 'SECRETAIRE', 'ADMIN']).optional(),
  specialty: z.string().trim().max(120).optional(),
  district: z.string().trim().max(120).optional(),
  sort: z.enum(['name', 'fee', 'experience', 'recent']).optional(),
});

const doctorProfileSchema = z.object({
  firstName: optionalText(80),
  lastName: optionalText(80),
  phone: optionalText(32),
  specialty: optionalText(120),
  clinic: optionalText(180),
  district: optionalText(120),
  experienceYears: z.coerce.number().int().min(0).max(70).optional(),
  fee: z.coerce.number().int().min(0).max(100000).optional(),
  inas: optionalText(40),
  hoursLabel: optionalText(80),
  bio: optionalText(2000),
  languages: z.array(z.string().trim().max(40)).max(10).optional(),
}).strict();

module.exports = {
  doctorProfileSchema,
  loginSchema,
  registerSchema,
  parentRegistration,
  pediatricianRegistration,
  secretaryRegistration,
  profileSchema,
  passwordChangeSchema,
  childSchema,
  childUpdateSchema,
  bookingSchema,
  rescheduleSchema,
  statusSchema,
  cancelSchema,
  evaluationSchema,
  contactSchema,
  slotSchema,
  scheduleSchema,
  userStatusSchema,
  validatePediatricianSchema,
  paginationSchema,
  email,
  password,
  isoDate,
  isoTime,
};
