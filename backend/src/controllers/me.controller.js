'use strict';

/**
 * Agrégats des tableaux de bord : une requête, plusieurs compteurs.
 * Le périmètre est toujours déterminé par la session (jamais par un paramètre).
 */
const { asyncHandler } = require('../utils/async');
const { getPrisma } = require('../lib/db');
const time = require('../lib/time');
const { AppointmentService } = require('../services/appointment.service');
const { PlanningService } = require('../services/planning.service');
const { notifications } = require('../services/notification.service');
const { forbidden } = require('../lib/errors');

const appointmentService = new AppointmentService();
const planning = new PlanningService();

const countFor = async (where) => getPrisma().appointment.count({ where });

const parentSummary = asyncHandler(async (req, res) => {
  const today = time.toISODate();
  const [children, upcoming, history, unread, next] = await Promise.all([
    getPrisma().child.count({ where: { parentId: req.user.id } }),
    countFor({ parentId: req.user.id, status: { in: ['PENDING', 'CONFIRMED'] }, date: { gte: time.isoToDate(today) } }),
    countFor({ parentId: req.user.id, status: { in: ['COMPLETED', 'CANCELLED'] } }),
    notifications.unreadCount(req.user.id),
    getPrisma().appointment.findFirst({
      where: { parentId: req.user.id, status: { in: ['PENDING', 'CONFIRMED'] }, date: { gte: time.isoToDate(today) } },
      orderBy: [{ date: 'asc' }, { time: 'asc' }],
      include: { evaluation: true, slot: true },
    }),
  ]);

  res.json({
    data: {
      role: 'PARENT',
      children,
      upcoming,
      history,
      unreadNotifications: unread,
      nextAppointment: next ? {
        id: next.id, code: next.code, date: time.dateToISO(next.date), heure: next.time,
        docteurName: next.doctorName, clinicName: next.clinicName, childName: next.childName,
        status: next.status.toLowerCase(),
      } : null,
    },
  });
});

const doctorSummary = asyncHandler(async (req, res) => {
  const today = time.toISODate();
  await planning.generateSlots(req.user.id, 21);
  const [todayCount, upcoming, completed, patients, unread, aggregate, week] = await Promise.all([
    countFor({ pediatricianId: req.user.id, date: time.isoToDate(today), status: { in: ['PENDING', 'CONFIRMED'] } }),
    countFor({ pediatricianId: req.user.id, date: { gte: time.isoToDate(today) }, status: { in: ['PENDING', 'CONFIRMED'] } }),
    countFor({ pediatricianId: req.user.id, status: 'COMPLETED' }),
    getPrisma().child.count({ where: { appointments: { some: { pediatricianId: req.user.id } } } }),
    notifications.unreadCount(req.user.id),
    getPrisma().evaluation.aggregate({
      where: { pediatricianUserId: req.user.id }, _avg: { rating: true }, _count: { _all: true },
    }),
    getPrisma().appointment.groupBy({
      by: ['date'],
      where: { pediatricianId: req.user.id, date: { gte: time.isoToDate(today) } },
      _count: { _all: true },
      orderBy: { date: 'asc' },
      take: 7,
    }),
  ]);

  res.json({
    data: {
      role: 'PEDIATRE',
      today: todayCount,
      upcoming,
      completed,
      patients,
      unreadNotifications: unread,
      rating: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
      reviews: aggregate._count._all,
      nextDays: week.map((row) => ({ date: time.dateToISO(row.date), total: row._count._all })),
      validationStatus: req.user.pediatricianProfile?.validationStatus || null,
    },
  });
});

const secretarySummary = asyncHandler(async (req, res) => {
  const scope = await appointmentService.scopeFor(req.user);
  const today = time.toISODate();
  await planning.generateSlots(scope.doctorId, 21);
  const [todayCount, pending, upcoming, unread] = await Promise.all([
    countFor({ pediatricianId: scope.doctorId, date: time.isoToDate(today), status: { in: ['PENDING', 'CONFIRMED'] } }),
    countFor({ pediatricianId: scope.doctorId, status: 'PENDING', date: { gte: time.isoToDate(today) } }),
    countFor({ pediatricianId: scope.doctorId, status: 'CONFIRMED', date: { gte: time.isoToDate(today) } }),
    notifications.unreadCount(req.user.id),
  ]);

  const doctor = await getPrisma().user.findUnique({
    where: { id: scope.doctorId }, select: { firstName: true, lastName: true, photo: true },
  });

  res.json({
    data: {
      role: 'SECRETAIRE',
      cabinet: doctor ? { id: scope.doctorId, name: `Dr ${doctor.firstName} ${doctor.lastName}`, photo: doctor.photo } : null,
      today: todayCount,
      pending,
      upcoming,
      unreadNotifications: unread,
    },
  });
});

const adminSummary = asyncHandler(async (req, res) => {
  const { AdminService } = require('../services/admin.service');
  res.json({ data: { role: 'ADMIN', ...(await new AdminService().dashboard()) } });
});

const summary = asyncHandler(async (req, res) => {
  if (req.user.role === 'PARENT') return parentSummary(req, res, () => {});
  if (req.user.role === 'PEDIATRE') return doctorSummary(req, res, () => {});
  if (req.user.role === 'SECRETAIRE') return secretarySummary(req, res, () => {});
  if (req.user.role === 'ADMIN') return adminSummary(req, res, () => {});
  throw forbidden();
});

module.exports = { summary, parentSummary, doctorSummary, secretarySummary, adminSummary };
