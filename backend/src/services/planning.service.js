'use strict';

/**
 * Planning des cabinets : horaires récurrents et publication des créneaux.
 *
 * Les créneaux sont générés à la demande (J → J+20) à partir des horaires
 * hebdomadaires. La génération est idempotente grâce à l'index unique
 * (pédiatre, date, heure) : `createMany({ skipDuplicates: true })`.
 */
const { getPrisma } = require('../lib/db');
const { PediatricianRepository, SlotRepository } = require('../repositories/user.repository');
const { badRequest, notFound, forbidden } = require('../lib/errors');
const time = require('../lib/time');

const HORIZON_DAYS = 21;
const SHIFTS = {
  morning: ['08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'],
  afternoon: ['13:30', '14:00', '14:30', '15:00', '15:30', '16:00', '16:30'],
  mixed: ['08:30', '09:00', '09:30', '10:00', '13:30', '14:00', '14:30'],
};

class PlanningService {
  constructor({ pediatricians = new PediatricianRepository(), slots = new SlotRepository() } = {}) {
    this.pediatricians = pediatricians;
    this.slots = slots;
  }

  static shiftTimes(shift) {
    return SHIFTS[shift] || SHIFTS.morning;
  }

  /** Horaires par défaut d'un cabinet selon son « shift ». */
  static defaultSchedules(shift = 'morning') {
    const times = PlanningService.shiftTimes(shift);
    return [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
      weekday,
      isOpen: weekday !== 5, // vendredi fermé
      slots: weekday !== 5 ? times : [],
    }));
  }

  async schedulesFor(doctorId) {
    const doctor = await this.pediatricians.findWithSchedules(doctorId);
    if (!doctor) throw notFound('Pédiatre introuvable.');
    return doctor.schedules.map((s) => ({ day: s.weekday, open: s.isOpen, slots: s.slots }));
  }

  /**
   * Publie les créneaux des `days` prochains jours pour un cabinet.
   * Retourne le nombre de créneaux réellement créés.
   */
  async generateSlots(doctorId, days = HORIZON_DAYS, client = null) {
    const db = client || getPrisma();
    const doctor = await db.pediatrician.findUnique({
      where: { userId: doctorId },
      include: { schedules: true },
    });
    if (!doctor) throw notFound('Pédiatre introuvable.');
    if (!doctor.schedules.length) return 0;

    const byWeekday = new Map(doctor.schedules.map((s) => [s.weekday, s]));
    const today = time.toISODate();
    const rows = [];

    for (let offset = 0; offset < days; offset += 1) {
      const iso = time.addDaysISO(today, offset);
      const weekday = time.weekdayOfISO(iso);
      const schedule = byWeekday.get(weekday);
      if (!schedule || !schedule.isOpen) continue;
      schedule.slots.forEach((slotTime) => {
        rows.push({ pediatricianUserId: doctorId, date: time.isoToDate(iso), time: slotTime });
      });
    }

    if (!rows.length) return 0;
    const created = await db.appointmentSlot.createMany({ data: rows, skipDuplicates: true });
    return created.count;
  }

  async generateForAllActive(days = HORIZON_DAYS) {
    const doctors = await getPrisma().pediatrician.findMany({
      where: { validationStatus: 'ACTIVE', visible: true },
      select: { userId: true },
    });
    let total = 0;
    for (const { userId } of doctors) {
      // eslint-disable-next-line no-await-in-loop
      total += await this.generateSlots(userId, days);
    }
    return total;
  }

  /** Agenda d'un cabinet : `count` jours à partir de `fromDate`. */
  async agenda(doctorId, { count = 7, fromDate } = {}) {
    await this.generateSlots(doctorId, HORIZON_DAYS);
    const start = fromDate && time.isValidISODate(fromDate) ? fromDate : time.toISODate();
    const end = time.addDaysISO(start, count - 1);
    const slots = await this.slots.listForDoctor(doctorId, {
      fromDate: time.isoToDate(start),
      toDate: time.isoToDate(end),
    });

    return Array.from({ length: count }, (_, index) => {
      const iso = time.addDaysISO(start, index);
      const daySlots = slots.filter((slot) => time.dateToISO(slot.date) === iso);
      return {
        date: iso,
        weekday: time.WEEKDAYS[time.weekdayOfISO(iso)],
        weekdayShort: time.WEEKDAYS_SHORT[time.weekdayOfISO(iso)],
        dayNumber: Number(iso.slice(8, 10)),
        monthShort: time.MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 4),
        isToday: iso === time.toISODate(),
        open: daySlots.filter((slot) => slot.status === 'OPEN'),
        booked: daySlots.filter((slot) => slot.status === 'BOOKED'),
        total: daySlots.length,
      };
    });
  }

  /** Créneaux disponibles d'une journée (endpoint public de réservation). */
  async availability(doctorId, date) {
    if (!time.isValidISODate(date)) throw badRequest('Date invalide (format attendu AAAA-MM-JJ).');
    const doctor = await this.pediatricians.findWithSchedules(doctorId);
    if (!doctor || !doctor.visible || doctor.validationStatus !== 'ACTIVE') throw notFound('Pédiatre introuvable.');
    await this.generateSlots(doctorId, HORIZON_DAYS);
    const slots = await this.slots.listForDoctor(doctorId, {
      fromDate: time.isoToDate(date),
      toDate: time.isoToDate(date),
    });
    return {
      date,
      weekday: time.WEEKDAYS[time.weekdayOfISO(date)],
      slots: slots.map((slot) => ({ id: slot.id, time: slot.time, status: slot.status })),
      availableCount: slots.filter((slot) => slot.status === 'OPEN').length,
    };
  }

  async addSlot(doctorId, { date, time: slotTime }, actorId) {
    if (!time.isValidISODate(date)) throw badRequest('Date invalide.');
    if (!time.isValidISOTime(slotTime)) throw badRequest('Heure invalide (format HH:MM).');
    if (time.compareISO(date, time.toISODate()) < 0) throw badRequest('Impossible de créer un créneau dans le passé.');

    const existing = await this.slots.findByKey(doctorId, time.isoToDate(date), slotTime);
    if (existing) throw badRequest('Ce créneau existe déjà pour cette date.');

    const created = await this.slots.create({
      data: { pediatricianUserId: doctorId, date: time.isoToDate(date), time: slotTime },
    });
    return created;
  }

  async removeSlot(doctorId, slotId) {
    const slot = await this.slots.findById(slotId);
    if (!slot || slot.pediatricianUserId !== doctorId) throw notFound('Créneau introuvable.');
    if (slot.status === 'BOOKED') throw badRequest('Impossible de supprimer un créneau déjà réservé.');
    await this.slots.delete(slotId);
    return true;
  }

  /**
   * Met à jour un jour du planning récurrent puis aligne les créneaux libres
   * déjà publiés (suppression des heures retirées, ajout des nouvelles).
   */
  async updateScheduleDay(doctorId, weekday, { isOpen, slots }) {
    const day = Number(weekday);
    if (!Number.isInteger(day) || day < 0 || day > 6) throw badRequest('Jour de la semaine invalide.');
    const times = Array.isArray(slots) ? [...new Set(slots)].sort() : [];
    if (isOpen && times.length === 0) throw badRequest('Un jour ouvert doit proposer au moins un horaire.');
    const invalid = times.find((slotTime) => !time.isValidISOTime(slotTime));
    if (invalid) throw badRequest(`Horaire invalide : ${invalid}.`);

    const db = getPrisma();
    const result = await db.$transaction(async (tx) => {
      const schedule = await tx.schedule.upsert({
        where: { pediatricianUserId_weekday: { pediatricianUserId: doctorId, weekday: day } },
        create: { pediatricianUserId: doctorId, weekday: day, isOpen, slots: times },
        update: { isOpen, slots: times },
      });

      const today = time.toISODate();
      const horizon = time.addDaysISO(today, HORIZON_DAYS - 1);
      const futureSlots = await tx.appointmentSlot.findMany({
        where: {
          pediatricianUserId: doctorId,
          status: 'OPEN',
          date: { gte: time.isoToDate(today), lte: time.isoToDate(horizon) },
        },
      });
      const wanted = new Set(isOpen ? times : []);
      const obsolete = futureSlots.filter((slot) => time.weekdayOfISO(time.dateToISO(slot.date)) === day
        && !wanted.has(slot.time));

      if (obsolete.length) {
        await tx.appointmentSlot.deleteMany({ where: { id: { in: obsolete.map((slot) => slot.id) } } });
      }
      return schedule;
    });

    await this.generateSlots(doctorId, HORIZON_DAYS);
    return { day: result.weekday, open: result.isOpen, slots: result.slots };
  }

  /**
   * Résout le cabinet autorisé pour l'acteur.
   * `doctorId` absent ⇒ on renvoie le cabinet de l'acteur (pédiatre = lui-même,
   * secrétaire = son cabinet rattaché) ; sinon la cible doit correspondre.
   */
  async assertDoctorAccess(actor, doctorId) {
    if (actor.role === 'ADMIN') {
      if (!doctorId) throw badRequest('Précisez le cabinet concerné.');
      return doctorId;
    }
    if (actor.role === 'PEDIATRE') {
      if (doctorId && actor.id !== doctorId) throw forbidden();
      return actor.id;
    }
    if (actor.role === 'SECRETAIRE') {
      const secretary = await getPrisma().secretary.findUnique({ where: { userId: actor.id } });
      if (!secretary?.pediatricianUserId) throw forbidden('Aucun cabinet n’est rattaché à votre compte.');
      if (doctorId && doctorId !== secretary.pediatricianUserId) throw forbidden();
      return secretary.pediatricianUserId;
    }
    throw forbidden();
  }
}

module.exports = { PlanningService, HORIZON_DAYS, SHIFTS };
