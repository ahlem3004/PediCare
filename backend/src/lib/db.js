'use strict';

/**
 * Connexion à PostgreSQL (DatabaseConnection du diagramme).
 *
 * Le client Prisma est généré en mode « driver adapter » : il n'embarque aucun
 * binaire Rust et dialogue avec PostgreSQL via `pg`. Cela rend l'installation
 * reproductible sur Kali (aucun téléchargement de moteur au postinstall) et
 * facilite les tests.
 */
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const config = require('../config/env');
const logger = require('./logger');

let prisma = null;
let connected = false;

const buildClient = (url) => {
  const adapter = new PrismaPg({
    connectionString: url,
    // Concurrence : un pool suffisant pour les tests de double réservation.
    max: Number(process.env.PG_POOL_MAX || 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });
  return new PrismaClient({
    adapter,
    log: config.isProduction ? [{ emit: 'event', level: 'error' }] : [],
  });
};

/** Instance Prisma partagée (lazy, pour éviter de connecter en important le module). */
const getPrisma = () => {
  if (!prisma) {
    prisma = buildClient(config.resolveDatabaseUrl());
    if (config.isProduction) {
      prisma.$on('error', (event) => logger.error('prisma.error', { message: event.message }));
    }
  }
  return prisma;
};

/** DatabaseConnection.connect() du diagramme de classes. */
const connect = async () => {
  if (connected) return getPrisma();
  await getPrisma().$queryRaw`SELECT 1`;
  connected = true;
  logger.info('database.connected', { env: config.env });
  return getPrisma();
};

const disconnect = async () => {
  if (!prisma) return;
  await prisma.$disconnect();
  prisma = null;
  connected = false;
};

const isConnected = () => connected;

/** Exécute un appel dans une transaction interactive (verrous métier inclus). */
const transaction = (fn, options = {}) => getPrisma().$transaction(fn, {
  maxWait: options.maxWait ?? 10_000,
  timeout: options.timeout ?? 15_000,
  isolationLevel: options.isolationLevel,
});

module.exports = { getPrisma, connect, disconnect, isConnected, transaction, buildClient };
