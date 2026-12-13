'use strict';

/**
 * Évaluations : seuls les parents peuvent noter, uniquement un rendez-vous
 * terminé qui leur appartient, et une seule fois par rendez-vous.
 */
const { EvaluationRepository, AppointmentRepository } = require('../repositories/user.repository');
const { notifications } = require('./notification.service');
const { badRequest, conflict, forbidden, notFound } = require('../lib/errors');

const toPublicEvaluation = (evaluation) => {
  if (!evaluation) return null;
  const parent = evaluation.parent;
  const authorName = evaluation.authorName
    || (parent ? `${parent.firstName} ${parent.lastName}` : 'Patient');
  return {
    id: evaluation.id,
    parentId: evaluation.parentId,
    parentName: authorName,
    pediatreId: evaluation.pediatricianUserId,
    rendezVousId: evaluation.appointmentId,
    note: evaluation.rating,
    rating: evaluation.rating,
    commentaire: evaluation.comment,
    comment: evaluation.comment,
    date: evaluation.createdAt,
  };
};

class EvaluationService {
  constructor({
    evaluations = new EvaluationRepository(),
    appointments = new AppointmentRepository(),
  } = {}) {
    this.evaluations = evaluations;
    this.appointments = appointments;
  }

  async listForDoctor(doctorId, { page = 1, pageSize = 20 } = {}) {
    const skip = (Math.max(1, page) - 1) * pageSize;
    const [items, total, aggregate] = await this.evaluations.listForDoctor(doctorId, { skip, take: pageSize });
    return {
      data: items.map(toPublicEvaluation),
      summary: {
        count: total,
        average: aggregate._avg.rating ? Math.round(aggregate._avg.rating * 10) / 10 : null,
      },
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async createForParent(actor, appointmentId, { note, commentaire = '' }) {
    if (actor.role !== 'PARENT') throw forbidden('Seul un parent peut évaluer une consultation.');
    const rating = Number(note);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw badRequest('La note doit être comprise entre 1 et 5.');

    const appointment = await this.appointments.findDetailed(appointmentId);
    if (!appointment) throw notFound('Rendez-vous introuvable.');
    if (appointment.parentId !== actor.id) throw forbidden();
    if (appointment.status !== 'COMPLETED') throw conflict('Seul un rendez-vous terminé peut être évalué.');

    const existing = await this.evaluations.findOne({ appointmentId });
    if (existing) throw conflict('Une évaluation a déjà été déposée pour ce rendez-vous.');

    const parent = appointment.parent;
    const created = await this.evaluations.create({
      data: {
        appointmentId,
        parentId: actor.id,
        pediatricianUserId: appointment.pediatricianId,
        rating,
        comment: String(commentaire).slice(0, 2000),
        authorName: parent ? `${parent.firstName} ${parent.lastName}` : appointment.parentName,
      },
      include: { parent: { select: { firstName: true, lastName: true } } },
    });

    await notifications.push(appointment.pediatricianId, {
      type: 'INFO',
      title: 'Nouvelle évaluation reçue',
      message: `${created.authorName} a attribué ${rating}/5 à la consultation du ${String(appointment.date).slice(0, 10)}.`,
    });

    return toPublicEvaluation(created);
  }

  async listForParent(actor) {
    const { getPrisma } = require('../lib/db');
    const items = await getPrisma().evaluation.findMany({
      where: { parentId: actor.id },
      orderBy: { createdAt: 'desc' },
    });
    return items.map(toPublicEvaluation);
  }
}

module.exports = { EvaluationService, toPublicEvaluation };
