'use strict';

/**
 * Authentification : inscription, connexion, profil, mot de passe.
 *
 * - Le rôle est toujours fixé par le serveur (jamais lu depuis le client pour
 *   créer un compte privilégié). `ADMIN` est impossible via l'API publique.
 * - Les mots de passe sont hachés avec bcrypt ; le hash ne sort jamais de la
 *   base (projection publique explicite).
 */
const { getPrisma } = require('../lib/db');
const { UserRepository, PROFILE_INCLUDE } = require('../repositories/user.repository');
const { hashPassword, verifyPassword, credentialFingerprint, PASSWORD_POLICY } = require('../lib/password');
const { badRequest, conflict, invalidCredentials, forbidden, unauthorized, notFound } = require('../lib/errors');
const { VerificationService } = require('./verification.service');
const { notifications } = require('./notification.service');
const logger = require('../lib/logger');

const ROLE_MAP = { parent: 'PARENT', pediatre: 'PEDIATRE', secretaire: 'SECRETAIRE' };

const STATUS_MESSAGES = {
  PENDING: 'Votre compte pédiatre est en attente de validation par l’administrateur.',
  REJECTED: 'Votre demande d’inscription a été refusée. Contactez l’administrateur.',
  SUSPENDED: 'Ce compte est suspendu. Contactez l’administrateur.',
};

/** Sérialise l'utilisateur pour l'API (aucun hash, aucun secret). */
const toPublicUser = (user) => {
  if (!user) return null;
  const base = {
    id: user.id,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `${user.firstName} ${user.lastName}`.trim(),
    phone: user.phone,
    address: user.address,
    photo: user.photo,
    role: user.role,
    status: user.status,
    notifyEmail: user.notifyEmail,
    notifySms: user.notifySms,
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt,
  };

  if (user.role === 'PEDIATRE' && user.pediatricianProfile) {
    const ped = user.pediatricianProfile;
    base.pediatrician = {
      specialty: ped.specialty,
      clinic: ped.clinic,
      district: ped.district,
      experienceYears: ped.experienceYears,
      experience: ped.experienceYears,
      fee: ped.fee,
      inas: ped.inas,
      hours: ped.hoursLabel,
      bio: ped.bio,
      languages: ped.languages,
      validationStatus: ped.validationStatus,
      visible: ped.visible,
      shift: ped.shift,
      schedules: (ped.schedules || []).map((s) => ({ day: s.weekday, open: s.isOpen, slots: s.slots })),
    };
  }
  if (user.role === 'SECRETAIRE' && user.secretaryProfile) {
    base.secretary = { pediatreId: user.secretaryProfile.pediatricianUserId };
  }
  if (user.role === 'ADMIN' && user.administratorProfile) {
    base.administrator = { lastAudit: user.administratorProfile.lastAudit };
  }
  return base;
};

class AuthService {
  constructor({ users = new UserRepository(), verifier = new VerificationService() } = {}) {
    this.users = users;
    this.verifier = verifier;
  }

  async login({ email, password }) {
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const user = await this.users.findByEmailWithPassword(normalizedEmail);

    // Comparaison systématique pour ne pas révéler l'existence du compte.
    const matches = user ? await verifyPassword(password, user.passwordHash) : await verifyPassword(password, '$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalid');

    if (!user || !matches) throw invalidCredentials();

    if (user.status !== 'ACTIVE') {
      throw forbidden(STATUS_MESSAGES[user.status] || 'Ce compte n’est pas actif.');
    }

    await this.users.update(user.id, { lastLoginAt: new Date() });
    logger.info('auth.login', { userId: user.id, role: user.role });
    // L'empreinte est stockée en session : elle invalidera la session si le
    // mot de passe change par la suite.
    const publicUser = toPublicUser(user);
    publicUser.credentialFingerprint = credentialFingerprint(user.passwordHash);
    return publicUser;
  }

  /** Empreinte du hachage courant (sert à réémettre une session). */
  async credentialFingerprintFor(userId) {
    const user = await getPrisma().user.findUnique({
      where: { id: userId }, select: { passwordHash: true },
    });
    if (!user) throw unauthorized();
    return { credentialFingerprint: credentialFingerprint(user.passwordHash) };
  }

  /**
   * Inscription publique. `role` accepté : parent | pediatre | secretaire.
   * Jamais `admin` (impossible à créer via cette route).
   */
  async register({ role, email, password, firstName, lastName, phone = '', address = '', ...profile }) {
    const dbRole = ROLE_MAP[String(role || '').toLowerCase()];
    if (!dbRole) throw badRequest('Rôle inconnu : seuls parent, pediatre et secretaire peuvent s’inscrire.');

    if (!PASSWORD_POLICY.test(password)) throw badRequest(PASSWORD_POLICY.message);

    const normalizedEmail = String(email).trim().toLowerCase();
    const existing = await this.users.findByEmail(normalizedEmail);
    if (existing) throw conflict('Un compte existe déjà avec cette adresse e-mail.', { reason: 'EMAIL_TAKEN' });

    const passwordHash = await hashPassword(password);

    if (dbRole === 'SECRETAIRE' && profile.pediatricianId) {
      const doctor = await getPrisma().pediatrician.findUnique({ where: { userId: profile.pediatricianId } });
      if (!doctor) throw badRequest('Le cabinet indiqué est introuvable.');
    }

    const user = await getPrisma().$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email: normalizedEmail,
          passwordHash,
          firstName: String(firstName).trim(),
          lastName: String(lastName).trim(),
          phone,
          address,
          role: dbRole,
          status: dbRole === 'PEDIATRE' ? 'PENDING' : 'ACTIVE',
        },
      });

      if (dbRole === 'PARENT') {
        await tx.parent.create({ data: { userId: created.id, emergencyTel: profile.emergencyTel || '' } });
      }
      if (dbRole === 'SECRETAIRE') {
        await tx.secretary.create({
          data: { userId: created.id, pediatricianUserId: profile.pediatricianId || null },
        });
      }
      if (dbRole === 'PEDIATRE') {
        await tx.pediatrician.create({
          data: {
            userId: created.id,
            specialty: profile.specialty || 'Pédiatrie générale',
            clinic: profile.clinic || '',
            district: profile.district || '',
            experienceYears: Number(profile.experience || 0),
            fee: Number(profile.fee || 1500),
            inas: profile.inas || '',
            hoursLabel: profile.hours || 'Dim – Jeu · 08:30 – 16:30',
            bio: profile.bio || '',
            languages: Array.isArray(profile.languages) && profile.languages.length ? profile.languages : ['Arabe', 'Français'],
            shift: profile.shift || 'morning',
            validationStatus: 'PENDING',
            visible: false,
          },
        });
        // Horaire par défaut : dimanche→jeudi, fermé le vendredi.
        const weekdays = [0, 1, 2, 3, 4, 5, 6];
        await tx.schedule.createMany({
          data: weekdays.map((weekday) => ({
            pediatricianUserId: created.id,
            weekday,
            isOpen: weekday !== 5,
            slots: weekday !== 5 ? ['08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'] : [],
          })),
        });
      }

      return created;
    });

    // Notifications attendues : bienvenue pour le parent, demande reçue pour le pédiatre.
    if (dbRole === 'PARENT') {
      await notifications.push(user.id, {
        type: 'INFO',
        title: 'Bienvenue sur PediCare',
        message: 'Votre compte est créé. Ajoutez vos enfants puis réservez un créneau en quelques clics.',
      });
    }
    if (dbRole === 'PEDIATRE') {
      await notifications.push(user.id, {
        type: 'INFO',
        title: 'Demande d’inscription reçue',
        message: 'Votre dossier sera examiné par l’administrateur. Vous serez notifié après validation.',
      });
      const admins = await getPrisma().user.findMany({ where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true } });
      await notifications.pushMany(admins.map((a) => a.id), {
        type: 'SYSTEM',
        title: 'Nouvelle demande d’inscription',
        message: `Le Dr ${user.firstName} ${user.lastName} demande à rejoindre l’annuaire.`,
      });
    }

    logger.info('auth.register', { userId: user.id, role: dbRole });
    const full = await this.users.findProfileById(user.id);
    return toPublicUser(full);
  }

  async profile(userId) {
    const user = await this.users.findProfileById(userId);
    if (!user) throw unauthorized();
    return toPublicUser(user);
  }

  async updateProfile(userId, patch) {
    const allowed = ['firstName', 'lastName', 'phone', 'address', 'photo', 'notifyEmail', 'notifySms'];
    const data = {};
    allowed.forEach((key) => {
      if (patch[key] !== undefined) data[key] = patch[key];
    });
    if (Object.keys(data).length === 0) throw badRequest('Aucune modification fournie.');

    await this.users.update(userId, data);
    const user = await this.users.findProfileById(userId);
    return toPublicUser(user);
  }

  async changePassword(userId, { currentPassword, newPassword }, currentSessionId = null) {
    if (!PASSWORD_POLICY.test(newPassword)) throw badRequest(PASSWORD_POLICY.message);
    const user = await getPrisma().user.findUnique({ where: { id: userId } });
    if (!user) throw unauthorized();
    const ok = await verifyPassword(currentPassword, user.passwordHash);
    if (!ok) throw badRequest('Le mot de passe actuel est incorrect.');
    if (await verifyPassword(newPassword, user.passwordHash)) {
      throw badRequest('Le nouveau mot de passe doit être différent de l’actuel.');
    }
    await this.users.update(userId, { passwordHash: await hashPassword(newPassword) });

    // Les sessions portent une empreinte du hachage : les autres sessions
    // deviennent automatiquement invalides. La session courante est réémise
    // avec la nouvelle empreinte par le contrôleur.
    logger.info('auth.password_changed', { userId });
    return true;
  }

  /** Vérification de contact : le code est généré côté serveur et non envoyé. */
  async requestContactVerification(userId, channel) {
    const user = await this.users.findProfileById(userId);
    if (!user) throw notFound();
    return this.verifier.issue(userId, channel);
  }

  async confirmContactVerification(userId, code) {
    return this.verifier.verify(userId, code);
  }
}

module.exports = { AuthService, toPublicUser, PROFILE_INCLUDE };
