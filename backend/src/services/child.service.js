'use strict';

/**
 * Enfants (sous-classe Enfant du diagramme).
 * Le parent est déduit de la session : impossible de lire ou modifier l'enfant
 * d'un autre compte (vérification systématique par `parentId`).
 */
const { ChildRepository } = require('../repositories/user.repository');
const { badRequest, forbidden, notFound } = require('../lib/errors');
const time = require('../lib/time');

const toPublicChild = (child) => {
  if (!child) return null;
  const ageMonths = child.birthDate
    ? Math.max(0, Math.floor((Date.now() - new Date(child.birthDate).getTime()) / (1000 * 60 * 60 * 24 * 30.44)))
    : null;
  return {
    id: child.id,
    parentId: child.parentId,
    firstName: child.firstName,
    lastName: child.lastName,
    birthDate: child.birthDate instanceof Date ? child.birthDate.toISOString().slice(0, 10) : String(child.birthDate).slice(0, 10),
    sex: child.sex,
    weight: child.weightKg != null ? `${Number(child.weightKg).toString().replace('.', ',')} kg` : '',
    weightKg: child.weightKg != null ? Number(child.weightKg) : null,
    bloodType: child.bloodType,
    notes: child.notes,
    ageMonths,
    createdAt: child.createdAt,
  };
};

/** « 21 kg » / 21 / "21,5kg" → 21.5 (Decimal) ; chaîne vide → null. */
const parseWeight = (value) => {
  if (value === null || value === undefined || value === '') return null;
  const numeric = Number(String(value).replace(',', '.').replace(/[^\d.]/g, ''));
  if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 150) return null;
  return Math.round(numeric * 10) / 10;
};

class ChildService {
  constructor({ children = new ChildRepository() } = {}) {
    this.children = children;
  }

  async listFor(parentId) {
    const items = await this.children.listForParent(parentId, { orderBy: { birthDate: 'asc' } });
    return items.map(toPublicChild);
  }

  async getFor(parentId, id) {
    const child = await this.children.findForParent(id, parentId);
    if (!child) throw notFound('Enfant introuvable.');
    return toPublicChild(child);
  }

  validatePayload(payload, { partial = false } = {}) {
    const errors = [];
    const required = ['firstName', 'lastName', 'birthDate', 'sex'];
    if (!partial) {
      required.forEach((key) => {
        if (!payload[key]) errors.push({ field: key, message: 'Champ obligatoire.' });
      });
    }
    if (payload.birthDate && !time.isValidISODate(payload.birthDate)) {
      errors.push({ field: 'birthDate', message: 'Date de naissance invalide.' });
    }
    if (payload.birthDate && time.compareISO(payload.birthDate, time.toISODate()) > 0) {
      errors.push({ field: 'birthDate', message: 'La date de naissance ne peut pas être future.' });
    }
    if (payload.sex && !['M', 'F'].includes(payload.sex)) {
      errors.push({ field: 'sex', message: 'Sexe attendu : M ou F.' });
    }
    if (errors.length) throw badRequest('Certaines informations de l’enfant sont invalides.', errors);
  }

  async create(parentId, payload) {
    this.validatePayload(payload);
    const child = await this.children.create({
      data: {
        parentId,
        firstName: String(payload.firstName).trim(),
        lastName: String(payload.lastName).trim(),
        birthDate: time.isoToDate(payload.birthDate),
        sex: payload.sex,
        weightKg: parseWeight(payload.weight),
        bloodType: String(payload.bloodType || '').slice(0, 4),
        notes: String(payload.notes || '').slice(0, 2000),
      },
    });
    return toPublicChild(child);
  }

  async update(parentId, id, payload) {
    const existing = await this.children.findForParent(id, parentId);
    if (!existing) throw notFound('Enfant introuvable.');
    if (payload.birthDate || payload.sex) this.validatePayload(payload, { partial: true });

    const data = {};
    ['firstName', 'lastName', 'bloodType', 'notes'].forEach((key) => {
      if (payload[key] !== undefined) data[key] = String(payload[key]).slice(0, key === 'notes' ? 2000 : 80);
    });
    if (payload.birthDate) data.birthDate = time.isoToDate(payload.birthDate);
    if (payload.sex) data.sex = payload.sex;
    if (payload.weight !== undefined) data.weightKg = parseWeight(payload.weight);

    const updated = await this.children.update(id, data);
    return toPublicChild(updated);
  }

  async remove(parentId, id) {
    const existing = await this.children.findForParent(id, parentId);
    if (!existing) throw notFound('Enfant introuvable.');
    await this.children.delete(id);
    return true;
  }

  /** Un cabinet ne peut consulter que les enfants ayant un rendez-vous chez lui. */
  async listForDoctor(doctorId) {
    const { getPrisma } = require('../lib/db');
    const rows = await getPrisma().child.findMany({
      where: { appointments: { some: { pediatricianId: doctorId } } },
      include: {
        parent: { select: { firstName: true, lastName: true, phone: true } },
        _count: { select: { appointments: true } },
      },
      orderBy: { lastName: 'asc' },
    });
    return rows.map((child) => ({
      ...toPublicChild(child),
      parentName: `${child.parent.firstName} ${child.parent.lastName}`,
      parentPhone: child.parent.phone,
      appointmentsCount: child._count.appointments,
    }));
  }

  /** Contrôle d'accès : un enfant n'est modifiable que par son parent. */
  async assertOwnership(parentId, childId) {
    const child = await this.children.findForParent(childId, parentId);
    if (!child) throw forbidden();
    return child;
  }
}

module.exports = { ChildService, toPublicChild, parseWeight };
