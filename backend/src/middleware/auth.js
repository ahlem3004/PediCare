'use strict';

/**
 * Authentification et autorisation côté serveur.
 *
 * Règle absolue : l'identité et le rôle proviennent **exclusivement** de la
 * session serveur (cookie HTTP-only). Aucun en-tête, corps ou paramètre fourni
 * par le client ne peut influencer l'identité ou les droits.
 */
const { getPrisma } = require('../lib/db');
const { unauthorized, forbidden } = require('../lib/errors');
const { credentialFingerprint } = require('../lib/password');

const PUBLIC_USER_SELECT = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  phone: true,
  address: true,
  photo: true,
  role: true,
  status: true,
  notifyEmail: true,
  notifySms: true,
  lastLoginAt: true,
  createdAt: true,
};

/**
 * Charge l'utilisateur de la session depuis la base à chaque requête :
 * une suspension ou suppression prend effet immédiatement.
 */
const loadUser = async (req, _res, next) => {
  try {
    const userId = req.session?.userId;
    if (!userId) {
      req.user = null;
      return next();
    }

    const prisma = getPrisma();
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        ...PUBLIC_USER_SELECT,
        passwordHash: true, // uniquement pour vérifier l'empreinte de session
        parentProfile: { select: { userId: true, emergencyTel: true } },
        pediatricianProfile: {
          select: {
            specialty: true, clinic: true, district: true, fee: true,
            validationStatus: true, visible: true, experienceYears: true,
          },
        },
        secretaryProfile: { select: { pediatricianUserId: true } },
      },
    });

    if (!user || user.status !== 'ACTIVE') {
      req.session?.destroy?.(() => {});
      req.user = null;
      return next();
    }

    // Le mot de passe a-t-il changé depuis l'ouverture de la session ?
    // Comparaison d'empreintes : invalide les sessions ouvertes ailleurs,
    // quel que soit le magasin de sessions utilisé.
    const expected = req.session?.credentialFingerprint;
    if (expected && expected !== credentialFingerprint(user.passwordHash)) {
      req.session?.destroy?.(() => {});
      req.user = null;
      return next();
    }

    // Le hachage ne doit jamais quitter le serveur, même par erreur.
    delete user.passwordHash;
    req.user = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

/** Exige une session valide. */
const requireAuth = (req, _res, next) => {
  if (!req.user) return next(unauthorized('Vous devez être connecté pour accéder à cette ressource.'));
  return next();
};

/** Exige une session valide et l'un des rôles indiqués. */
const requireRole = (...roles) => (req, _res, next) => {
  if (!req.user) return next(unauthorized('Vous devez être connecté pour accéder à cette ressource.'));
  if (!roles.includes(req.user.role)) return next(forbidden());
  return next();
};

/** Vérifie que le compte est dans un état permettant d'agir (pédiatre validé). */
const requireValidatedPediatrician = (req, _res, next) => {
  if (req.user?.role !== 'PEDIATRE') return next(forbidden());
  if (req.user.pediatricianProfile?.validationStatus !== 'ACTIVE') {
    return next(forbidden('Votre compte est en attente de validation par l’administrateur.'));
  }
  return next();
};

/** Raccourcis lisibles dans les routes. */
const isParent = requireRole('PARENT');
const isPediatrician = requireRole('PEDIATRE');
const isSecretary = requireRole('SECRETAIRE');
const isAdmin = requireRole('ADMIN');
const isStaff = requireRole('SECRETAIRE', 'ADMIN');

module.exports = {
  PUBLIC_USER_SELECT,
  loadUser,
  requireAuth,
  requireRole,
  requireValidatedPediatrician,
  isParent,
  isPediatrician,
  isSecretary,
  isAdmin,
  isStaff,
};
