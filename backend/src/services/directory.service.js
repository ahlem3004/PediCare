'use strict';

/**
 * Annuaire public des pédiatres + disponibilités.
 * Aucune donnée sensible (e-mail personnel, INAS complet) n'est exposée ici.
 */
const { getPrisma } = require('../lib/db');
const { PediatricianRepository } = require('../repositories/user.repository');
const { notFound, forbidden } = require('../lib/errors');
const time = require('../lib/time');

const toPublicDoctor = (record, stats = null) => {
  const user = record.user || {};
  return {
    id: record.userId,
    firstName: user.firstName,
    lastName: user.lastName,
    fullName: `Dr ${user.firstName} ${user.lastName}`,
    photo: user.photo || '',
    specialty: record.specialty,
    district: record.district,
    clinic: record.clinic,
    experience: record.experienceYears,
    fee: record.fee,
    hours: record.hoursLabel,
    bio: record.bio,
    languages: record.languages,
    phone: user.phone || '',
    visible: record.visible,
    validationStatus: record.validationStatus,
    rating: stats?.rating ?? null,
    reviewsCount: stats?.count ?? 0,
  };
};

class DirectoryService {
  constructor({ pediatricians = new PediatricianRepository() } = {}) {
    this.pediatricians = pediatricians;
  }

  async list({ search, specialty, district, page = 1, pageSize = 12, sort }) {
    const skip = (Math.max(1, page) - 1) * pageSize;
    const orderBy = {
      name: [{ user: { lastName: 'asc' } }],
      fee: [{ fee: 'asc' }],
      experience: [{ experienceYears: 'desc' }],
      recent: [{ createdAt: 'desc' }],
    }[sort] || [{ user: { lastName: 'asc' } }];

    const { items, total } = await this.pediatricians.listDirectory({
      search, specialty, district, skip, take: pageSize, orderBy,
    });

    // Agrégats d'évaluations en une requête (évite N+1).
    const ids = items.map((item) => item.userId);
    const aggregates = ids.length
      ? await getPrisma().evaluation.groupBy({
        by: ['pediatricianUserId'],
        where: { pediatricianUserId: { in: ids } },
        _avg: { rating: true },
        _count: { _all: true },
      })
      : [];
    const statsByDoctor = new Map(aggregates.map((row) => [row.pediatricianUserId, {
      rating: row._avg.rating ? Math.round(row._avg.rating * 10) / 10 : null,
      count: row._count._all,
    }]));

    return {
      data: items.map((item) => toPublicDoctor(item, statsByDoctor.get(item.userId))),
      pagination: {
        page: Math.max(1, page),
        pageSize,
        total,
        totalPages: Math.max(1, Math.ceil(total / pageSize)),
      },
      filters: {
        specialties: [...new Set(items.map((item) => item.specialty))],
        districts: [...new Set(items.map((item) => item.district))],
      },
    };
  }

  async getPublicProfile(doctorId) {
    const record = await this.pediatricians.findWithSchedules(doctorId);
    if (!record || !record.visible || record.validationStatus !== 'ACTIVE') throw notFound('Pédiatre introuvable.');

    const [aggregate, reviews] = await Promise.all([
      getPrisma().evaluation.aggregate({ where: { pediatricianUserId: doctorId }, _avg: { rating: true }, _count: { _all: true } }),
      getPrisma().evaluation.findMany({
        where: { pediatricianUserId: doctorId },
        orderBy: { createdAt: 'desc' },
        take: 20,
        select: { id: true, rating: true, comment: true, authorName: true, createdAt: true },
      }),
    ]);

    return {
      ...toPublicDoctor(record, {
        rating: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
        count: aggregate._count._all,
      }),
      schedules: record.schedules.map((schedule) => ({
        day: schedule.weekday,
        open: schedule.isOpen,
        slots: schedule.slots,
      })),
      reviews: reviews.map((review) => ({
        id: review.id,
        rating: review.rating,
        comment: review.comment,
        author: review.authorName,
        date: review.createdAt,
      })),
    };
  }

  /** Liste des spécialités et quartiers réellement présents (filtres UI). */
  async facets() {
    const [specialties, districts] = await Promise.all([
      getPrisma().pediatrician.findMany({
        where: { validationStatus: 'ACTIVE', visible: true },
        distinct: ['specialty'],
        select: { specialty: true },
        orderBy: { specialty: 'asc' },
      }),
      getPrisma().pediatrician.findMany({
        where: { validationStatus: 'ACTIVE', visible: true },
        distinct: ['district'],
        select: { district: true },
        orderBy: { district: 'asc' },
      }),
    ]);
    return {
      specialties: specialties.map((row) => row.specialty).filter(Boolean),
      districts: districts.map((row) => row.district).filter(Boolean),
      feeRange: await Promise.all([
        getPrisma().pediatrician.aggregate({ _min: { fee: true } }),
        getPrisma().pediatrician.aggregate({ _max: { fee: true } }),
      ]).then(([min, max]) => ({ min: min._min.fee, max: max._max.fee })),
    };
  }

  /** Le pédiatre connecté gère son propre profil ; l'admin peut tout modifier. */
  async updateOwnProfile(actor, payload) {
    if (actor.role !== 'PEDIATRE' && actor.role !== 'ADMIN') throw forbidden();
    const doctorId = actor.role === 'PEDIATRE' ? actor.id : payload.doctorId;
    if (!doctorId) throw forbidden();

    const allowed = ['specialty', 'clinic', 'district', 'experienceYears', 'fee', 'inas', 'hoursLabel', 'bio', 'languages', 'visible'];
    const data = {};
    allowed.forEach((key) => {
      if (payload[key] !== undefined) data[key] = payload[key];
    });
    // Un pédiatre ne peut pas modifier son propre statut de validation.
    if (actor.role !== 'ADMIN') delete data.visible;
    if (typeof data.fee === 'number' && (data.fee < 0 || data.fee > 100000)) throw forbidden('Tarif invalide.');

    // Identité : colonnes de `users`, jamais le rôle ni le statut.
    const identity = {};
    ['firstName', 'lastName', 'phone'].forEach((key) => {
      if (payload[key] !== undefined) identity[key] = payload[key];
    });
    if (!payload.address && payload.clinic) identity.address = payload.clinic;

    const updated = await getPrisma().$transaction(async (tx) => {
      if (Object.keys(identity).length) {
        await tx.user.update({ where: { id: doctorId }, data: identity });
      }
      return tx.pediatrician.update({
        where: { userId: doctorId },
        data,
        include: { user: { select: { firstName: true, lastName: true, photo: true, phone: true } } },
      });
    });
    return toPublicDoctor(updated);
  }

  /** Agenda public d'un cabinet (7 jours par défaut). */
  async availability(planning, doctorId, { count = 7, from } = {}) {
    return planning.agenda(doctorId, { count: Math.min(21, Math.max(1, count)), fromDate: from });
  }
}

module.exports = { DirectoryService, toPublicDoctor };
