'use strict';

/**
 * Formulaire de contact public : le message est réellement persisté et visible
 * par les administrateurs. Aucune promesse d'envoi d'e-mail.
 */
const { getPrisma } = require('../lib/db');
const { ContactMessageRepository } = require('../repositories/user.repository');
const { notifications } = require('./notification.service');
const { notFound } = require('../lib/errors');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

class ContactService {
  constructor({ messages = new ContactMessageRepository() } = {}) {
    this.messages = messages;
  }

  async submit({ name, email, subject, message }, authorId = null) {
    if (!EMAIL_RE.test(String(email)) || String(message).trim().length < 10) {
      const { badRequest } = require('../lib/errors');
      throw badRequest('Le contenu du message est invalide.');
    }

    const created = await this.messages.create({
      data: {
        name: String(name).trim().slice(0, 140),
        email: String(email).trim().toLowerCase().slice(0, 160),
        subject: String(subject).trim().slice(0, 180),
        message: String(message).slice(0, 4000),
        authorId: authorId || null,
      },
    });

    // Prévient tous les administrateurs actifs (notification in-app).
    const admins = await getPrisma().user.findMany({
      where: { role: 'ADMIN', status: 'ACTIVE' }, select: { id: true },
    });
    await notifications.pushMany(admins.map((admin) => admin.id), {
      type: 'INFO',
      title: 'Nouveau message de contact',
      message: `${created.name} — ${created.subject}`,
    });

    return { id: created.id, receivedAt: created.createdAt };
  }

  async list({ page = 1, pageSize = 20, unreadOnly = false } = {}) {
    const where = unreadOnly ? { read: false } : {};
    const [items, total] = await Promise.all([
      this.messages.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: (page - 1) * pageSize, take: pageSize,
      }),
      this.messages.count(where),
    ]);
    return {
      data: items,
      pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) },
    };
  }

  async markRead(id) {
    const record = await this.messages.findById(id);
    if (!record) throw notFound('Message introuvable.');
    if (record.read) return record;
    return this.messages.update(id, { read: true });
  }

  async unreadCount() {
    return this.messages.count({ read: false });
  }
}

module.exports = { ContactService, EMAIL_RE };
