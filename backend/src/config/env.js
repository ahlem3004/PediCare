'use strict';

/**
 * Configuration centralisée, validée au démarrage.
 * Aucune valeur secrète n'est écrite dans le code : tout vient de l'environnement.
 */
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '..', '.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isProduction = NODE_ENV === 'production';
const isTest = NODE_ENV === 'test';

const REQUIRED_IN_PRODUCTION = ['DATABASE_URL', 'SESSION_SECRET'];
const MISSING = REQUIRED_IN_PRODUCTION.filter((key) => !process.env[key]);

if (isProduction && MISSING.length) {
  throw new Error(`Variables d'environnement manquantes en production : ${MISSING.join(', ')}`);
}
if (isProduction && process.env.SESSION_SECRET && process.env.SESSION_SECRET.length < 32) {
  throw new Error('SESSION_SECRET doit contenir au moins 32 caractères en production.');
}

const port = Number(process.env.PORT || 4000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT invalide : attendu un entier entre 1 et 65535.');
}

const databaseUrl = process.env.DATABASE_URL
  || 'postgresql://pedicare:pedicare@127.0.0.1:5432/pedicare?schema=public';

/** Base dédiée aux tests : jamais la base de développement. */
const testDatabaseUrl = process.env.TEST_DATABASE_URL || databaseUrl;

const resolveDatabaseUrl = () => (isTest ? testDatabaseUrl : databaseUrl);

if (isTest && resolveDatabaseUrl() === databaseUrl && !/test/i.test(resolveDatabaseUrl())) {
  // Garde-fou : on refuse d'effacer une base qui ne ressemble pas à une base de test.
  throw new Error(
    'TEST_DATABASE_URL doit pointer vers une base dédiée (nom contenant « test ») afin de ne jamais effacer les données de développement.',
  );
}

const allowedOrigins = String(process.env.FRONTEND_ORIGIN || 'http://localhost:8000')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

module.exports = {
  env: NODE_ENV,
  isProduction,
  isTest,
  port,
  databaseUrl,
  testDatabaseUrl,
  resolveDatabaseUrl,
  sessionSecret: process.env.SESSION_SECRET || 'pedicare-developpement-secret-non-prod',
  sessionTtlMs: Number(process.env.SESSION_TTL_MS || 1000 * 60 * 60 * 8),
  allowedOrigins,
  demoPassword: process.env.SEED_DEMO_PASSWORD || 'Pedicare2026',
  demoSeedEnabled: !isProduction,
  apiPrefix: '/api/v1',
  timezone: 'Africa/Algiers',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS || (isTest ? 4 : 12)),
  trustProxy: process.env.TRUST_PROXY === 'true',
  logLevel: process.env.LOG_LEVEL || (isTest ? 'silent' : 'info'),
  // Répertoire servi en statique : racine du dépôt en local, surchargé en
  // conteneur via FRONTEND_DIR (l'image copie l'interface dans /app).
  frontendDir: process.env.FRONTEND_DIR
    ? path.resolve(process.env.FRONTEND_DIR)
    : path.resolve(__dirname, '..', '..', '..'),
};
