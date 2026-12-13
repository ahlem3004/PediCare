'use strict';

/**
 * Administration : validation des pédiatres, suspension, statistiques, audit.
 * Chaque action sensible est journalisée (`activity_logs`) avec l'acteur réel
 * et l'adresse IP — jamais avec le rôle fourni par le client.
 */
const { getPrisma } = require('../lib/db');
const { UserRepository, ActivityLogRepository, AppointmentRepository } = require('../repositories/user.repository');
const { notifications } = require('./notification.service');
const { badRequest, conflict, forbidden, notFound } = require('../lib/errors');
const time = require('../lib/time');
const logger = require('../lib/logger');

class AdminService {
  constructor({
    users = new UserRepository(),
    activity = new ActivityLogRepository(),
    appointments = new AppointmentRepository(),
  } = {}) {
    this.users = users;
    this.activity = activity;
    this.appointments = appointments;
  }

  async log(actor, action, entity, entityId, metadata = null, ip = null) {
    return this.activity.create({
      data: {
        actorId: actor?.id || null,
        action,
        entity,
        entityId: entityId ? String(entityId) : null,
        metadata: metadata || undefined,
        ipAddress: ip ? String(ip).slice(0, 64) : null,
      },
    });
  }

  async listUsers({ role, status, search, page = 1, pageSize = 20 }) {
    const { items, total } = await this.users.listPublic({
      role, status, search, skip: (page - 1) * pageSize, take: pageSize,
    });
    return {
      data: items,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async pendingPediatricians({ page = 1, pageSize = 20 } = {}) {
    const [items, total] = await this.pendingList(page, pageSize);
    return {
      data: items.map((record) => ({
        id: record.userId,
        firstName: record.user.firstName,
        lastName: record.user.lastName,
        email: record.user.email,
        phone: record.user.phone,
        specialty: record.specialty,
        district: record.district,
        clinic: record.clinic,
        experience: record.experienceYears,
        fee: record.fee,
        bio: record.bio,
        languages: record.languages,
        requestedAt: record.createdAt,
        status: record.user.status,
      })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async pendingList(page, pageSize) {
    const db = getPrisma();
    return Promise.all([
      db.pediatrician.findMany({
        where: { validationStatus: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          user: {
            select: {
              id: true, firstName: true, lastName: true, email: true, phone: true, status: true, createdAt: true,
            },
          },
        },
      }),
      db.pediatrician.count({ where: { validationStatus: 'PENDING' } }),
    ]);
  }

  /** Validation d'un pédiatre : passe le compte ACTIVE + publie l'annuaire. */
  async validatePediatrician(actor, doctorId, { fee } = {}, ip = null) {
    if (actor.role !== 'ADMIN') throw forbidden();
    const doctor = await getPrisma().pediatrician.findUnique({ where: { userId: doctorId }, include: { user: true } });
    if (!doctor) throw notFound('Demande introuvable.');
    if (doctor.validationStatus === 'ACTIVE') throw conflict('Ce pédiatre est déjà validé.');

    const result = await getPrisma().$transaction(async (tx) => {
      const user = await tx.user.update({ where: { id: doctorId }, data: { status: 'ACTIVE' } });
      const pediatrician = await tx.pediatrician.update({
        where: { userId: doctorId },
        data: {
          validationStatus: 'ACTIVE',
          visible: true,
          validatedAt: new Date(),
          ...(Number.isFinite(fee) && fee >= 0 ? { fee } : {}),
        },
      });
      return { user, pediatrician };
    });

    await notifications.push(doctorId, {
      type: 'SYSTEM',
      title: 'Compte validé',
      message: 'Votre cabinet est désormais visible dans l’annuaire PediCare. Vous pouvez recevoir des réservations.',
    });
    await this.log(actor, 'PEDIATRICIAN_VALIDATED', 'pediatrician', doctorId, { fee: result.pediatrician.fee }, ip);
    logger.info('admin.pediatrician_validated', { doctorId, actor: actor.id });
    return result.pediatrician;
  }

  async rejectPediatrician(actor, doctorId, { reason = '' } = {}, ip = null) {
    const doctor = await getPrisma().pediatrician.findUnique({ where: { userId: doctorId } });
    if (!doctor) throw notFound('Demande introuvable.');
    if (doctor.validationStatus === 'REJECTED') throw conflict('Cette demande est déjà refusée.');

    await getPrisma().$transaction(async (tx) => {
      await tx.user.update({ where: { id: doctorId }, data: { status: 'REJECTED' } });
      await tx.pediatrician.update({
        where: { userId: doctorId },
        data: { validationStatus: 'REJECTED', visible: false },
      });
    });

    await notifications.push(doctorId, {
      type: 'WARNING',
      title: 'Demande refusée',
      message: reason ? `Motif : ${reason}` : 'Votre demande d’inscription a été refusée.',
    });
    await this.log(actor, 'PEDIATRICIAN_REJECTED', 'pediatrician', doctorId, { reason }, ip);
    return true;
  }

  async suspendUser(actor, userId, { reason = '' } = {}, ip = null) {
    if (actor.id === userId) throw forbidden('Vous ne pouvez pas suspendre votre propre compte.');
    const user = await getPrisma().user.findUnique({ where: { id: userId } });
    if (!user) throw notFound('Utilisateur introuvable.');
    if (user.role === 'ADMIN') throw forbidden('Un administrateur ne peut pas être suspendu via l’API.');
    if (user.status === 'SUSPENDED') throw conflict('Ce compte est déjà suspendu.');

    await getPrisma().$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status: 'SUSPENDED' } });
      await tx.session.deleteMany({ where: { userId } }); // sessions actives révoquées
      if (user.role === 'PEDIATRE') {
        await tx.pediatrician.updateMany({
          where: { userId }, data: { validationStatus: 'SUSPENDED', visible: false },
        });
      }
    });

    await notifications.push(userId, {
      type: 'WARNING',
      title: 'Compte suspendu',
      message: reason ? `Motif : ${reason}` : 'Votre compte a été suspendu par l’administrateur.',
    });
    await this.log(actor, 'USER_SUSPENDED', 'user', userId, { reason }, ip);
    logger.warn('admin.user_suspended', { userId, actor: actor.id });
    return true;
  }

  async reactivateUser(actor, userId, ip = null) {
    const user = await getPrisma().user.findUnique({ where: { id: userId } });
    if (!user) throw notFound('Utilisateur introuvable.');
    if (user.status === 'ACTIVE') throw conflict('Ce compte est déjà actif.');

    await getPrisma().$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { status: 'ACTIVE' } });
      if (user.role === 'PEDIATRE') {
        await tx.pediatrician.updateMany({
          where: { userId }, data: { validationStatus: 'ACTIVE', visible: true },
        });
      }
    });

    await notifications.push(userId, {
      type: 'INFO', title: 'Compte réactivé', message: 'Votre accès à PediCare a été rétabli.',
    });
    await this.log(actor, 'USER_REACTIVATED', 'user', userId, null, ip);
    return true;
  }

  /** Tableau de bord : indicateurs agrégés et séries pour les graphiques. */
  async dashboard() {
    const db = getPrisma();
    const today = time.toISODate();

    const [usersByRole, appointmentsByStatus, todayAppointments, revenue, last14Days, pendingDoctors, evaluations,
      childrenCount, slotStats, notificationCount] = await Promise.all([
      db.user.groupBy({ by: ['role'], _count: { _all: true } }),
      db.appointment.groupBy({ by: ['status'], _count: { _all: true } }),
      db.appointment.count({ where: { date: time.isoToDate(today), status: { in: ['PENDING', 'CONFIRMED'] } } }),
      db.appointment.aggregate({ where: { status: 'COMPLETED' }, _sum: { fee: true } }),
      db.$queryRaw`
        SELECT to_char(date, 'YYYY-MM-DD') AS day, count(*)::int AS total,
               count(*) FILTER (WHERE status = 'COMPLETED')::int AS completed
          FROM appointments
         WHERE date >= ${time.isoToDate(today)}::date - INTERVAL '14 days'
         GROUP BY day ORDER BY day ASC
      `,
      db.pediatrician.count({ where: { validationStatus: 'PENDING' } }),
      db.evaluation.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
      db.child.count(),
      // Créneaux : total publié et nombre encore libre.
      getPrisma().appointmentSlot.groupBy({ by: ['status'], _count: { _all: true } }),
      getPrisma().notification.count(),
    ]);

    const roleCounts = Object.fromEntries(usersByRole.map((row) => [row.role, row._count._all]));
    const statusCounts = Object.fromEntries(appointmentsByStatus.map((row) => [row.status, row._count._all]));

    return {
      users: {
        total: Object.values(roleCounts).reduce((sum, value) => sum + value, 0),
        parents: roleCounts.PARENT || 0,
        pediatricians: roleCounts.PEDIATRE || 0,
        secretaries: roleCounts.SECRETAIRE || 0,
        administrators: roleCounts.ADMIN || 0,
      },
      appointments: {
        total: Object.values(statusCounts).reduce((sum, value) => sum + value, 0),
        pending: statusCounts.PENDING || 0,
        confirmed: statusCounts.CONFIRMED || 0,
        completed: statusCounts.COMPLETED || 0,
        cancelled: statusCounts.CANCELLED || 0,
        today: todayAppointments,
      },
      children: childrenCount,
      slots: Object.fromEntries(slotStats.map((row) => [row.status, row._count._all])),
      notifications: notificationCount,
      revenue: revenue._sum.fee || 0,
      evaluations: { count: evaluations._count._all, average: evaluations._avg.rating ? Math.round(evaluations._avg.rating * 10) / 10 : null },
      pendingDoctorRequests: pendingDoctors,
      activity: last14Days.map((row) => ({ date: row.day, total: row.total, completed: row.completed })),
    };
  }

  async activityLogs({ page = 1, pageSize = 30 } = {}) {
    const [items, total] = await this.activity.listRecent({ skip: (page - 1) * pageSize, take: pageSize });
    return {
      data: items.map((entry) => ({
        id: entry.id,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        actor: entry.actor ? `${entry.actor.firstName} ${entry.actor.lastName}` : 'Système',
        actorRole: entry.actor?.role || null,
        metadata: entry.metadata,
        ip: entry.ipAddress,
        createdAt: entry.createdAt,
      })),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }
}

module.exports = { AdminService };
