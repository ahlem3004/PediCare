'use strict';

/**
 * Repository<T> génériques du diagramme de classes.
 * Les services ne parlent jamais directement à Prisma : ils passent par ces
 * dépôts, ce qui isole les détails de persistance et facilite les tests.
 */
const { getPrisma } = require('../lib/db');

class BaseRepository {
  constructor(delegate) {
    this.delegate = delegate;
  }

  get db() { return getPrisma()[this.delegate]; }

  findById(id, options = {}) { return this.db.findUnique({ where: { id }, ...options }); }
  findOne(where, options = {}) { return this.db.findFirst({ where, ...options }); }
  findMany(where = {}, options = {}) { return this.db.findMany({ where, ...options }); }
  count(where = {}) { return this.db.count({ where }); }
  /** `payload` est la valeur Prisma : { data } ou { data, include, select… }. */
  create(payload, options = {}) { return this.db.create({ ...payload, ...options }); }
  createMany(payload, options = {}) { return this.db.createMany({ ...payload, ...options }); }
  update(id, data, options = {}) { return this.db.update({ where: { id }, data, ...options }); }
  updateMany(where, data) { return this.db.updateMany({ where, data }); }
  delete(id, options = {}) { return this.db.delete({ where: { id }, ...options }); }
  deleteMany(where) { return this.db.deleteMany({ where }); }
  upsert(where, create, update) { return this.db.upsert({ where, create, update }); }
}

module.exports = { BaseRepository };
