'use strict';

/**
 * Utilitaires de test d'intégration HTTP.
 * Chaque suite tourne sur la base `TEST_DATABASE_URL` (réinitialisée au
 * démarrage) et démarre l'application Express sur un port éphémère.
 */
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { Client } = require('pg');

process.env.NODE_ENV = 'test';
process.env.LOG_LEVEL = 'silent';
// bcrypt volontairement léger en test : 4 tours au lieu de 12.
process.env.BCRYPT_ROUNDS = '4';

const ROOT = path.join(__dirname, '..');
require('dotenv').config({ path: path.join(ROOT, '.env') });

const TEST_URL = process.env.TEST_DATABASE_URL;
if (!TEST_URL || !/test/i.test(TEST_URL)) {
  console.error('TEST_DATABASE_URL doit pointer vers une base dédiée (nom contenant « test »).');
  process.exit(1);
}

/** Applique le schéma sur une base vide (migration SQL de référence). */
const resetDatabase = async () => {
  const client = new Client({ connectionString: TEST_URL });
  await client.connect();
  try {
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');
  } finally {
    await client.end();
  }

  const sql = fs.readFileSync(path.join(ROOT, 'prisma', 'migrations', '0001_init', 'migration.sql'), 'utf8');
  const migrationClient = new Client({ connectionString: TEST_URL });
  await migrationClient.connect();
  try {
    await migrationClient.query(sql);
  } finally {
    await migrationClient.end();
  }
};

/** Rejoue le seed idempotent (utilisé aussi pour tester sa répétabilité). */
const runSeed = () => execFileSync(process.execPath, [path.join(ROOT, 'prisma', 'seed.js')], {
  env: { ...process.env, DATABASE_URL: TEST_URL, NODE_ENV: 'test', BCRYPT_ROUNDS: '4', SEED_DEMO_PASSWORD: 'Pedicare2026' },
  stdio: 'pipe',
});

/** Démarre l'application sur un port libre et renvoie un client HTTP. */
const startServer = async () => {
  process.env.DATABASE_URL = TEST_URL;
  const { createApp } = require('../src/app');
  const app = createApp({ withStatic: false });

  const server = await new Promise((resolve) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}/api/v1`;

  /** Client qui conserve les cookies de session comme un navigateur. */
  const agent = (cookies = {}) => {
    const jar = { ...cookies };

    const request = async (method, route, body, headers = {}) => {
      const cookieHeader = Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; ');
      const response = await fetch(`${base}${route}`, {
        method,
        headers: {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(cookieHeader ? { Cookie: cookieHeader } : {}),
          ...headers,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });

      const setCookie = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
      setCookie.forEach((raw) => {
        const [pair] = raw.split(';');
        const index = pair.indexOf('=');
        const key = pair.slice(0, index).trim();
        const value = pair.slice(index + 1).trim();
        if (value === '' || /expires=thu, 01 jan 1970/i.test(raw)) delete jar[key];
        else jar[key] = value;
      });

      const text = await response.text();
      let json = null;
      if (text) {
        try { json = JSON.parse(text); } catch { json = { raw: text }; }
      }
      return { status: response.status, body: json, headers: response.headers, cookies: { ...jar } };
    };

    return {
      get: (route, headers) => request('GET', route, undefined, headers),
      post: (route, body, headers) => request('POST', route, body ?? {}, headers),
      patch: (route, body, headers) => request('PATCH', route, body ?? {}, headers),
      put: (route, body, headers) => request('PUT', route, body ?? {}, headers),
      delete: (route, headers) => request('DELETE', route, undefined, headers),
      jar,
    };
  };

  const close = () => new Promise((resolve) => server.close(resolve));

  return { base, agent, close, port };
};

/** Connexion d'un compte de démonstration, renvoie un agent authentifié. */
const loginAs = async (ctx, email, password = 'Pedicare2026') => {
  const client = ctx.agent();
  const response = await client.post('/auth/login', { email, password });
  if (response.status !== 200) {
    throw new Error(`Connexion impossible pour ${email} (${response.status}) : ${JSON.stringify(response.body)}`);
  }
  return { client, user: response.body.data.user };
};

const DEMO = {
  admin: 'admin@pedicare.dz',
  parent: 'parent@pedicare.dz',
  parent2: 'samira.belaid@pedicare.dz',
  doctor: 'amine.benali@pedicare.dz',
  doctor2: 'sara.khelifi@pedicare.dz',
  secretary: 'secretaire@pedicare.dz',
  pendingDoctor: 'mourad.talbi@pedicare.dz',
  password: 'Pedicare2026',
};

module.exports = { resetDatabase, runSeed, startServer, loginAs, DEMO, TEST_URL, ROOT };
