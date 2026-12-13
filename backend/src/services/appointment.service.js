'use strict';

/**
 * Rendez-vous : réservation, transitions de statut, liste et détail.
 *
 * Garanties de concurrence :
 *  1. la réservation s'exécute dans une transaction ;
 *  2. le créneau est verrouillé (`SELECT … FOR UPDATE`) pendant la vérification ;
 *  3. l'index unique partiel PostgreSQL (pédiatre, date, heure) où statut actif
 *     refuse catégoriquement un doublon, même en cas de course entre deux
 *     transactions ;
 *  4. le code de vérification est unique et regénéré en cas de collision.
 *
 * Deux parents qui cliquent au même instant : un seul obtient un 201, l'autre
 * reçoit un 409 `SLOT_TAKEN`.
 */
const { getPrisma } = require('../lib/db');
const time = require('../lib/time');
const { verificationCode } = require('../lib/codes');
const { PediatricianRepository, ChildRepository, AppointmentRepository, SlotRepository, UserRepository } = require('../repositories/user.repository');
const { notifications } = require('./notification.service');
const { PlanningService, HORIZON_DAYS } = require('./planning.service');
const { badRequest, conflict, forbidden, notFound } = require('../lib/errors');
const logger = require('../lib/logger');

/** Transitions autorisées du cycle de vie d'un rendez-vous. */
const TRANSITIONS = {
  PENDING: ['CONFIRMED', 'CANCELLED', 'NO_SHOW'],
  CONFIRMED: ['COMPLETED', 'CANCELLED', 'NO_SHOW'],
  COMPLETED: [],
  CANCELLED: ['PENDING'], // seule la réactivation par un secrétaire/admin est permise
  NO_SHOW: ['CONFIRMED', 'CANCELLED'],
};

const ACTIVE_STATUSES = ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'];
const FR_STATUS = {
  PENDING: 'en attente de confirmation',
  CONFIRMED: 'confirmé',
  COMPLETED: 'terminé',
  CANCELLED: 'annulé',
  NO_SHOW: 'non présenté',
};

const toPublicAppointment = (record) => {
  if (!record) return null;
  return {
    id: record.id,
    code: record.code,
    parentId: record.parentId,
    enfantId: record.childId,
    pediatreId: record.pediatricianId,
    secretaireId: record.secretaryId,
    date: time.dateToISO(record.date),
    heure: record.time,
    motif: record.motif,
    status: record.status.toLowerCase(),
    statusLabel: FR_STATUS[record.status],
    source: record.source.toLowerCase(),
    childName: record.childName,
    parentName: record.parentName,
    phone: record.childPhone,
    docteurName: record.doctorName,
    clinic: record.clinicName,
    fee: record.fee,
    cancelReason: record.cancelReason,
    completedAt: record.completedAt,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    hasEvaluation: Boolean(record.evaluation),
    slot: record.slot
      ? { id: record.slot.id, date: time.dateToISO(record.slot.date), time: record.slot.time, status: record.slot.status }
      : null,
  };
};

class AppointmentService {
  constructor({
    pediatricians = new PediatricianRepository(),
    children = new ChildRepository(),
    appointments = new AppointmentRepository(),
    slots = new SlotRepository(),
    users = new UserRepository(),
    planning = new PlanningService(),
  } = {}) {
    this.pediatricians = pediatricians;
    this.children = children;
    this.appointments = appointments;
    this.slots = slots;
    this.users = users;
    this.planning = planning;
  }

  /** Contexte d'identité : cabinet(s) auxquels l'utilisateur a accès. */
  async scopeFor(user) {
    if (user.role === 'PEDIATRE') return { doctorId: user.id };
    if (user.role === 'SECRETAIRE') {
      const db = getPrisma();
      const secretary = await db.secretary.findUnique({ where: { userId: user.id } });
      if (!secretary?.pediatricianUserId) throw forbidden('Aucun cabinet n’est rattaché à votre compte.');
      return { doctorId: secretary.pediatricianUserId };
    }
    return null;
  }

  /**
   * Réservation. `actor` = utilisateur en session.
   * Un parent réserve uniquement pour ses propres enfants ; un secrétaire ou
   * un administrateur peut saisir un patient hors plateforme.
   */
  async book(actor, input) {
    const { pediatreId, date, heure, motif = 'Consultation', enfantId = null } = input;
    if (!time.isValidISODate(date)) throw badRequest('Date invalide (AAAA-MM-JJ).');
    if (!time.isValidISOTime(heure)) throw badRequest('Heure invalide (HH:MM).');
    if (time.compareISO(date, time.toISODate()) < 0) throw badRequest('La date choisie est déjà passée.');

    // Un membre du cabinet ne peut réserver que pour SON cabinet.
    if (actor.role === 'SECRETAIRE') {
      const scope = await this.scopeFor(actor);
      if (scope.doctorId !== pediatreId) throw forbidden('Ce cabinet n’est pas le vôtre.');
    }
    if (actor.role === 'PEDIATRE' && actor.id !== pediatreId) throw forbidden();

    const doctor = await this.pediatricians.pricingFor(pediatreId);
    if (!doctor || doctor.validationStatus !== 'ACTIVE' || doctor.userStatus !== 'ACTIVE') {
      throw notFound('Ce pédiatre n’est pas disponible à la réservation.');
    }

    // Identité : pour un parent, elle vient de la session, jamais du corps.
    let parentId = null;
    let child = null;
    let childName;
    let parentName;
    let phone = '';

    if (actor.role === 'PARENT') {
      parentId = actor.id;
      const parent = await this.users.findProfileById(actor.id);
      parentName = `${parent.firstName} ${parent.lastName}`;
      phone = parent.phone || '';
      if (enfantId) {
        child = await this.children.findForParent(enfantId, actor.id);
        if (!child) throw forbidden('Cet enfant n’est pas rattaché à votre compte.');
        childName = `${child.firstName} ${child.lastName}`;
      } else {
        childName = parentName;
      }
    } else {
      // Staff : patient hors plateforme autorisé, mais champs obligatoires.
      const { childName: name, parentName: guardian, phone: tel } = input;
      if (!name || !guardian) throw badRequest('Le nom de l’enfant et du parent sont obligatoires.');
      childName = String(name).slice(0, 160);
      parentName = String(guardian).slice(0, 160);
      phone = String(tel || '').slice(0, 32);
    }

    // Les créneaux du jour J→J+20 doivent exister avant la vérification.
    await this.planning.generateSlots(pediatreId, HORIZON_DAYS);

    const status = actor.role === 'PARENT' ? 'PENDING' : (input.status || 'CONFIRMED');
    const source = actor.role === 'PARENT' ? 'PARENT' : (actor.role === 'SECRETAIRE' ? 'SECRETAIRE' : 'ADMIN');

    const created = await getPrisma().$transaction(async (tx) => {
      // 1. Verrou pessimiste sur le créneau : les transactions concurrentes
      //    attendent ici, puis la seconde trouvera le créneau déjà réservé.
      const rows = await tx.$queryRaw`
        SELECT id, status FROM appointment_slots
         WHERE pediatrician_user_id = ${pediatreId}::uuid
           AND date = ${time.isoToDate(date)}::date
           AND time = ${heure}
         FOR UPDATE
      `;
      const slot = rows[0];
      if (!slot) throw conflict('Ce créneau n’existe pas dans le planning du cabinet.', { reason: 'SLOT_NOT_FOUND' });
      if (slot.status !== 'OPEN') throw conflict('Ce créneau vient d’être réservé. Merci d’en choisir un autre.', { reason: 'SLOT_TAKEN' });

      // 2. Double vérification métier (au cas où le créneau serait resté OPEN).
      const clash = await tx.appointment.findFirst({
        where: {
          pediatricianId: pediatreId,
          date: time.isoToDate(date),
          time: heure,
          status: { in: ACTIVE_STATUSES },
        },
      });
      if (clash) throw conflict('Ce créneau vient d’être réservé. Merci d’en choisir un autre.', { reason: 'SLOT_TAKEN' });

      // 3. Insertion : l'index unique partiel sert de filet de sécurité final.
      let code = verificationCode();
      let appointment = null;
      for (let attempt = 0; attempt < 5 && !appointment; attempt += 1) {
        try {
          appointment = await tx.appointment.create({
            data: {
              code,
              slotId: slot.id,
              parentId,
              childId: child?.id || null,
              pediatricianId: pediatreId,
              secretaryId: actor.role === 'SECRETAIRE' ? actor.id : null,
              date: time.isoToDate(date),
              time: heure,
              motif: String(motif).slice(0, 180) || 'Consultation',
              status,
              source,
              childName,
              parentName,
              childPhone: phone,
              doctorName: doctor.doctorName,
              clinicName: doctor.clinic,
              fee: doctor.fee,
            },
          });
        } catch (error) {
          const isCodeCollision = /appointments_code_key/.test(error?.message || '');
          if (!isCodeCollision || attempt === 4) throw error;
          code = verificationCode();
        }
      }

      // 4. Les notifications sont écrites dans la même transaction.
      const doctorMessage = `${parentName} a réservé le ${time.formatShortFR(date)} à ${heure} pour ${childName}.`;
      await notifications.push(pediatreId, {
        type: 'APPOINTMENT', title: 'Nouvelle réservation', message: doctorMessage,
      }, tx);

      if (parentId) {
        await notifications.push(parentId, {
          type: 'APPOINTMENT',
          title: 'Rendez-vous enregistré',
          message: `Votre rendez-vous avec ${doctor.doctorName} le ${time.formatShortFR(date)} à ${heure} est ${FR_STATUS[status]}. Code : ${appointment.code}.`,
        }, tx);
      }

      const secretary = await tx.user.findFirst({
        where: { role: 'SECRETAIRE', status: 'ACTIVE', secretaryProfile: { pediatricianUserId: pediatreId } },
        select: { id: true },
      });
      if (secretary) {
        await notifications.push(secretary.id, {
          type: 'APPOINTMENT',
          title: 'Nouveau rendez-vous au planning',
          message: `${childName} — ${time.formatShortFR(date)} à ${heure} avec ${doctor.doctorName}.`,
        }, tx);
      }

      return appointment;
    }, { isolationLevel: 'ReadCommitted' });

    logger.info('appointment.created', { id: created.id, doctorId: pediatreId, date, heure });
    const detailed = await this.appointments.findDetailed(created.id);
    return toPublicAppointment(detailed);
  }

  /** Liste filtrée selon le rôle et les paramètres. */
  async list(actor, query = {}) {
    const where = {};
    if (actor.role === 'PARENT') {
      where.parentId = actor.id;
    } else if (actor.role === 'PEDIATRE') {
      where.pediatricianId = actor.id;
    } else if (actor.role === 'SECRETAIRE') {
      const { doctorId } = await this.scopeFor(actor);
      where.pediatricianId = doctorId;
    } else if (actor.role === 'ADMIN' && query.pediatreId) {
      where.pediatricianId = query.pediatreId;
    }

    if (query.status) {
      const statuses = String(query.status).split(',').map((s) => s.trim().toUpperCase()).filter(Boolean);
      const valid = statuses.filter((s) => FR_STATUS[s]);
      if (!valid.length) throw badRequest('Statut de filtre invalide.');
      where.status = { in: valid };
    }
    if (query.from || query.to) {
      where.date = {};
      if (query.from && time.isValidISODate(query.from)) where.date.gte = time.isoToDate(query.from);
      if (query.to && time.isValidISODate(query.to)) where.date.lte = time.isoToDate(query.to);
    }
    if (query.search) {
      where.OR = [
        { childName: { contains: query.search, mode: 'insensitive' } },
        { parentName: { contains: query.search, mode: 'insensitive' } },
        { code: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    if (query.childId) where.childId = query.childId;

    const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(query.pageSize, 10) || 50));

    const [items, total] = await Promise.all([
      this.appointments.listDetailed(where, {
        orderBy: [{ date: query.order === 'asc' ? 'asc' : 'desc' }, { time: query.order === 'asc' ? 'asc' : 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      this.appointments.count(where),
    ]);

    return {
      data: items.map(toPublicAppointment),
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  /** Détail : un parent ne voit que ses rendez-vous, un cabinet les siens. */
  async getById(actor, id) {
    const record = await this.appointments.findDetailed(id);
    if (!record) throw notFound('Rendez-vous introuvable.');
    await this.assertCanAccess(actor, record);
    return toPublicAppointment(record);
  }

  async assertCanAccess(actor, record) {
    if (actor.role === 'ADMIN') return;
    if (actor.role === 'PARENT' && record.parentId === actor.id) return;
    if (actor.role === 'PEDIATRE' && record.pediatricianId === actor.id) return;
    if (actor.role === 'SECRETAIRE') {
      const { doctorId } = await this.scopeFor(actor);
      if (record.pediatricianId === doctorId) return;
    }
    throw forbidden();
  }

  /** Change le statut en respectant la machine à états. */
  async changeStatus(actor, id, target, { reason = '' } = {}) {
    const next = String(target || '').toUpperCase();
    if (!FR_STATUS[next]) throw badRequest('Statut cible inconnu.');

    const record = await this.appointments.findDetailed(id);
    if (!record) throw notFound('Rendez-vous introuvable.');
    await this.assertCanAccess(actor, record);

    // Un parent ne peut qu'annuler son propre rendez-vous, et seulement avant la consultation.
    if (actor.role === 'PARENT') {
      if (next !== 'CANCELLED') throw forbidden('Un parent ne peut qu’annuler un rendez-vous.');
      if (record.parentId !== actor.id) throw forbidden();
      if (['COMPLETED', 'CANCELLED'].includes(record.status)) {
        throw conflict('Ce rendez-vous ne peut plus être annulé.');
      }
    }

    const allowed = TRANSITIONS[record.status] || [];
    if (!allowed.includes(next)) {
      throw conflict(`Transition impossible : ${FR_STATUS[record.status]} → ${next.toLowerCase()}.`, {
        from: record.status, to: next, allowed,
      });
    }
    if (next === 'CANCELLED' && actor.role !== 'PARENT' && !reason) {
      throw badRequest('Un motif d’annulation est requis.');
    }

    const updated = await getPrisma().$transaction(async (tx) => {
      const data = {
        status: next,
        ...(next === 'CANCELLED' ? { cancelReason: String(reason || '').slice(0, 180) || null } : {}),
        ...(next === 'COMPLETED' ? { completedAt: new Date() } : {}),
        ...(next === 'PENDING' ? { cancelReason: null } : {}),
      };
      const result = await tx.appointment.update({ where: { id }, data });

      if (next === 'CANCELLED') {
        const who = actor.role === 'PARENT' ? 'Le parent' : 'Le cabinet';
        const message = `${who} a annulé le rendez-vous du ${time.formatShortFR(record.date && time.dateToISO(record.date))} à ${record.time}${reason ? ` (${reason})` : ''}.`;
        const recipients = [record.parentId, record.pediatricianId].filter((userId) => userId && userId !== actor.id);
        for (const userId of recipients) {
          // eslint-disable-next-line no-await-in-loop
          await notifications.push(userId, { type: 'WARNING', title: 'Rendez-vous annulé', message }, tx);
        }
      }
      if (next === 'CONFIRMED' && record.parentId) {
        await notifications.push(record.parentId, {
          type: 'APPOINTMENT',
          title: 'Rendez-vous confirmé',
          message: `Votre rendez-vous avec ${record.doctorName} le ${time.formatShortFR(time.dateToISO(record.date))} à ${record.time} est confirmé.`,
        }, tx);
      }
      if (next === 'COMPLETED' && record.parentId) {
        await notifications.push(record.parentId, {
          type: 'INFO',
          title: 'Consultation terminée',
          message: `Vous pouvez désormais évaluer ${record.doctorName} depuis votre espace.`,
        }, tx);
      }
      return result;
    });

    logger.info('appointment.status_changed', { id, from: record.status, to: next, actor: actor.id });
    return toPublicAppointment(await this.appointments.findDetailed(updated.id));
  }

  /** Annulation simplifiée (route POST /:id/cancel). */
  async cancel(actor, id, reason) {
    return this.changeStatus(actor, id, 'CANCELLED', { reason: reason || (actor.role === 'PARENT' ? 'Annulé par le parent' : '') });
  }

  /** Reprogrammation : nouveau créneau obligatoirement libre, code conservé. */
  async reschedule(actor, id, { date, heure }) {
    if (!time.isValidISODate(date) || !time.isValidISOTime(heure)) throw badRequest('Date ou heure invalide.');
    if (time.compareISO(date, time.toISODate()) < 0) throw badRequest('Impossible de reprogrammer dans le passé.');

    const record = await this.appointments.findDetailed(id);
    if (!record) throw notFound('Rendez-vous introuvable.');
    await this.assertCanAccess(actor, record);
    if (!['PENDING', 'CONFIRMED'].includes(record.status)) {
      throw conflict('Seul un rendez-vous à venir peut être reprogrammé.');
    }

    await this.planning.generateSlots(record.pediatricianId, HORIZON_DAYS);

    const updated = await getPrisma().$transaction(async (tx) => {
      const rows = await tx.$queryRaw`
        SELECT id, status FROM appointment_slots
         WHERE pediatrician_user_id = ${record.pediatricianId}::uuid
           AND date = ${time.isoToDate(date)}::date
           AND time = ${heure}
         FOR UPDATE
      `;
      const slot = rows[0];
      if (!slot) throw conflict('Ce créneau n’existe pas.', { reason: 'SLOT_NOT_FOUND' });
      if (slot.status !== 'OPEN' && slot.id !== record.slotId) {
        throw conflict('Ce créneau n’est plus disponible.', { reason: 'SLOT_TAKEN' });
      }

      const result = await tx.appointment.update({
        where: { id },
        data: {
          slotId: slot.id,
          date: time.isoToDate(date),
          time: heure,
          status: actor.role === 'PARENT' ? 'PENDING' : 'CONFIRMED',
        },
      });

      const recipients = [record.parentId, record.pediatricianId].filter((userId) => userId && userId !== actor.id);
      for (const userId of recipients) {
        // eslint-disable-next-line no-await-in-loop
        await notifications.push(userId, {
          type: 'REMINDER',
          title: 'Rendez-vous reprogrammé',
          message: `Le rendez-vous de ${record.childName} est déplacé au ${time.formatShortFR(date)} à ${heure}.`,
        }, tx);
      }
      return result;
    });

    return toPublicAppointment(await this.appointments.findDetailed(updated.id));
  }

  /** Agenda du jour pour un cabinet (secrétaire / pédiatre). */
  async dayAgenda(actor, date) {
    const iso = date && time.isValidISODate(date) ? date : time.toISODate();
    const where = { date: time.isoToDate(iso), status: { in: ['PENDING', 'CONFIRMED'] } };
    if (actor.role === 'PEDIATRE') where.pediatricianId = actor.id;
    else if (actor.role === 'SECRETAIRE') where.pediatricianId = (await this.scopeFor(actor)).doctorId;

    const items = await this.appointments.listDetailed(where, { orderBy: [{ time: 'asc' }] });
    return { date: iso, data: items.map(toPublicAppointment) };
  }
}

module.exports = {
  AppointmentService,
  toPublicAppointment,
  TRANSITIONS,
  FR_STATUS,
  ACTIVE_STATUSES,
};
