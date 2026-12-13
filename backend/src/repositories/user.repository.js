'use strict';

const { BaseRepository } = require('./base.repository');
const { getPrisma } = require('../lib/db');

/** Projection publique : ne contient JAMAIS `passwordHash`. */
const PUBLIC_FIELDS = {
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
  isDemo: true,
  lastLoginAt: true,
  createdAt: true,
};

/** Projection complète d'un profil, utilisée par les espaces connectés. */
const PROFILE_INCLUDE = {
  parentProfile: true,
  pediatricianProfile: { include: { schedules: { orderBy: { weekday: 'asc' } } } },
  secretaryProfile: true,
  administratorProfile: true,
};

class UserRepository extends BaseRepository {
  constructor() { super('user'); }

  findByEmail(email) {
    return this.db.findFirst({ where: { email: { equals: String(email).trim().toLowerCase(), mode: 'insensitive' } } });
  }

  findByEmailWithPassword(email) {
    return this.db.findFirst({
      where: { email: { equals: String(email).trim().toLowerCase(), mode: 'insensitive' } },
      include: PROFILE_INCLUDE,
    });
  }

  findPublicById(id) {
    return this.db.findUnique({ where: { id }, select: PUBLIC_FIELDS });
  }

  findProfileById(id) {
    return this.db.findUnique({ where: { id }, include: PROFILE_INCLUDE });
  }

  async listPublic({ role, status, search, skip = 0, take = 20, orderBy = { createdAt: 'desc' } }) {
    const where = {};
    if (role) where.role = role;
    if (status) where.status = status;
    if (search) {
      where.OR = [
        { firstName: { contains: search, mode: 'insensitive' } },
        { lastName: { contains: search, mode: 'insensitive' } },
        { email: { contains: search, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await Promise.all([
      this.db.findMany({ where, select: PUBLIC_FIELDS, skip, take, orderBy }),
      this.db.count({ where }),
    ]);
    return { items, total };
  }

  /** Recherche le(e) secrétaire rattaché(e) à un cabinet. */
  findSecretaryForPediatrician(pediatricianId) {
    return this.db.findFirst({
      where: { role: 'SECRETAIRE', status: 'ACTIVE', secretaryProfile: { pediatricianUserId: pediatricianId } },
      select: PUBLIC_FIELDS,
    });
  }
}

class PediatricianRepository extends BaseRepository {
  constructor() { super('pediatrician'); }

  /** Annuaire public : seuls les cabinets validés et visibles. */
  async listDirectory({ search, specialty, district, skip = 0, take = 12, orderBy = { createdAt: 'desc' } }) {
    const where = {
      validationStatus: 'ACTIVE',
      visible: true,
      user: { status: 'ACTIVE' },
    };
    if (specialty) where.specialty = { contains: specialty, mode: 'insensitive' };
    if (district) where.district = { contains: district, mode: 'insensitive' };
    if (search) {
      where.OR = [
        { user: { firstName: { contains: search, mode: 'insensitive' } } },
        { user: { lastName: { contains: search, mode: 'insensitive' } } },
        { specialty: { contains: search, mode: 'insensitive' } },
        { district: { contains: search, mode: 'insensitive' } },
        { clinic: { contains: search, mode: 'insensitive' } },
      ];
    }
    const [items, total] = await Promise.all([
      this.db.findMany({
        where,
        skip,
        take,
        orderBy,
        include: {
          user: { select: { id: true, firstName: true, lastName: true, email: true, photo: true, phone: true } },
          _count: { select: { evaluations: true } },
        },
      }),
      this.db.count({ where }),
    ]);
    return { items, total };
  }

  findWithSchedules(userId) {
    return this.db.findUnique({
      where: { userId },
      include: {
        schedules: { orderBy: { weekday: 'asc' } },
        user: { select: { id: true, firstName: true, lastName: true, email: true, photo: true, status: true } },
      },
    });
  }

  listPending({ skip = 0, take = 20 }) {
    return Promise.all([
      this.db.findMany({
        where: { validationStatus: 'PENDING' },
        skip,
        take,
        orderBy: { createdAt: 'asc' },
        include: { user: { select: { id: true, firstName: true, lastName: true, email: true, phone: true } } },
      }),
      this.db.count({ where: { validationStatus: 'PENDING' } }),
    ]);
  }

  /** Tarif et identité du cabinet, utilisés pour figer les données du rendez-vous. */
  async pricingFor(userId) {
    const record = await this.db.findUnique({
      where: { userId },
      include: { user: { select: { firstName: true, lastName: true, status: true } } },
    });
    if (!record) return null;
    return {
      fee: record.fee,
      clinic: record.clinic,
      doctorName: `Dr. ${record.user.firstName} ${record.user.lastName}`,
      validationStatus: record.validationStatus,
      visible: record.visible,
      userStatus: record.user.status,
    };
  }
}

class SecretaryRepository extends BaseRepository {
  constructor() { super('secretary'); }

  findForUser(userId) {
    return this.db.findUnique({ where: { userId }, include: { pediatrician: true } });
  }
}

class ChildRepository extends BaseRepository {
  constructor() { super('child'); }

  listForParent(parentId, { orderBy = { createdAt: 'desc' } } = {}) {
    return this.db.findMany({ where: { parentId }, orderBy });
  }

  findForParent(id, parentId) {
    return this.db.findFirst({ where: { id, parentId } });
  }
}

class SlotRepository extends BaseRepository {
  constructor() { super('appointmentSlot'); }

  listForDoctor(doctorId, { fromDate, toDate, status } = {}) {
    const where = { pediatricianUserId: doctorId };
    if (fromDate || toDate) {
      where.date = {};
      if (fromDate) where.date.gte = fromDate;
      if (toDate) where.date.lte = toDate;
    }
    if (status) where.status = status;
    return this.db.findMany({ where, orderBy: [{ date: 'asc' }, { time: 'asc' }] });
  }

  findByKey(doctorId, date, time) {
    return this.db.findFirst({ where: { pediatricianUserId: doctorId, date, time } });
  }
}

class AppointmentRepository extends BaseRepository {
  constructor() { super('appointment'); }

  findDetailed(id) {
    return this.db.findUnique({
      where: { id },
      include: {
        evaluation: true,
        parent: { select: { id: true, firstName: true, lastName: true, email: true } },
        child: true,
      },
    });
  }

  listDetailed(where = {}, options = {}) {
    return this.db.findMany({
      where,
      include: { evaluation: true, slot: true },
      ...options,
    });
  }

  /** Rendez-vous actif d'un créneau (contrainte métier : zéro ou un). */
  findActiveForSlot(slotId) {
    return this.db.findFirst({
      where: { slotId, status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] } },
    });
  }
}

class EvaluationRepository extends BaseRepository {
  constructor() { super('evaluation'); }

  listForDoctor(doctorId, { skip = 0, take = 20 } = {}) {
    return Promise.all([
      this.db.findMany({
        where: { pediatricianUserId: doctorId },
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { parent: { select: { firstName: true, lastName: true } } },
      }),
      this.db.count({ where: { pediatricianUserId: doctorId } }),
      this.db.aggregate({ where: { pediatricianUserId: doctorId }, _avg: { rating: true } }),
    ]);
  }
}

class NotificationRepository extends BaseRepository {
  constructor() { super('notification'); }

  listForUser(userId, { skip = 0, take = 20, unreadOnly = false } = {}) {
    const where = { userId, ...(unreadOnly ? { read: false } : {}) };
    return Promise.all([
      this.db.findMany({ where, orderBy: { createdAt: 'desc' }, skip, take }),
      this.db.count({ where }),
      this.db.count({ where: { userId, read: false } }),
    ]);
  }
}

class ContactMessageRepository extends BaseRepository {
  constructor() { super('contactMessage'); }
}

class ActivityLogRepository extends BaseRepository {
  constructor() { super('activityLog'); }

  listRecent({ skip = 0, take = 20 } = {}) {
    return Promise.all([
      this.db.findMany({
        orderBy: { createdAt: 'desc' },
        skip,
        take,
        include: { actor: { select: { firstName: true, lastName: true, role: true } } },
      }),
      this.db.count(),
    ]);
  }
}

module.exports = {
  PUBLIC_FIELDS,
  PROFILE_INCLUDE,
  UserRepository,
  PediatricianRepository,
  SecretaryRepository,
  ChildRepository,
  SlotRepository,
  AppointmentRepository,
  EvaluationRepository,
  NotificationRepository,
  ContactMessageRepository,
  ActivityLogRepository,
};
