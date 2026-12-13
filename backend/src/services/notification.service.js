'use strict';

/**
 * Service de notifications persistées (patron Observer).
 *
 * Le service est un « sujet » : il persiste la notification puis prévient ses
 * observateurs (journalisation, diffusion temps réel future…). Aucun e-mail ni
 * SMS n'est envoyé : seules les notifications in-app sont garanties, ce qui est
 * annoncé tel quel dans l'interface.
 */
const { getPrisma } = require('../lib/db');
const { NotificationRepository } = require('../repositories/user.repository');
const logger = require('../lib/logger');

class Subject {
  constructor() { this.observers = new Set(); }

  subscribe(observer) {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  notify(event) {
    this.observers.forEach((observer) => {
      try {
        observer(event);
      } catch (error) {
        logger.warn('notification.observer_failed', { message: error.message });
      }
    });
  }
}

class NotificationService extends Subject {
  constructor(repository = new NotificationRepository()) {
    super();
    this.repo = repository;
  }

  /**
   * Persiste une notification. Peut s'exécuter dans une transaction
   * (`client` fourni) pour rester atomique avec l'action métier.
   */
  async push(userId, { type = 'INFO', title, message }, client = null) {
    if (!userId) return null;
    const delegate = client ? client.notification : getPrisma().notification;
    const record = await delegate.create({
      data: {
        userId,
        type,
        title: String(title).slice(0, 120),
        message: String(message).slice(0, 500),
      },
    });
    this.notify({ event: 'notification:created', notification: record });
    return record;
  }

  /** Notifie plusieurs destinataires en ignorant les doublons et comptes absents. */
  async pushMany(userIds, payload, client = null) {
    const unique = [...new Set(userIds.filter(Boolean))];
    const records = [];
    for (const userId of unique) {
      // eslint-disable-next-line no-await-in-loop
      records.push(await this.push(userId, payload, client));
    }
    return records;
  }

  async list(userId, options = {}) {
    const { skip = 0, take = 20, unreadOnly = false } = options;
    const [items, total, unread] = await this.repo.listForUser(userId, { skip, take, unreadOnly });
    return { items, total, unread };
  }

  async unreadCount(userId) {
    return this.repo.count({ userId, read: false });
  }

  async markRead(userId, notificationId) {
    const record = await this.repo.findOne({ id: notificationId, userId });
    if (!record) return null;
    if (record.read) return record;
    return this.repo.update(notificationId, { read: true });
  }

  async markAllRead(userId) {
    const result = await this.repo.updateMany({ userId, read: false }, { read: true });
    return result.count;
  }

  async remove(userId, notificationId) {
    const record = await this.repo.findOne({ id: notificationId, userId });
    if (!record) return false;
    await this.repo.delete(notificationId);
    return true;
  }
}

const notifications = new NotificationService();

// Observateur par défaut : journalisation (aucune donnée sensible).
notifications.subscribe(({ notification }) => {
  logger.debug('notification.persisted', { id: notification.id, userId: notification.userId, type: notification.type });
});

module.exports = { NotificationService, notifications };
