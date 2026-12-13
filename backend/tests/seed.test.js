'use strict';

/**
 * Seed : contenu attendu, idempotence, et refus en production.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const path = require('node:path');
const { Client } = require('pg');
const { resetDatabase, runSeed, TEST_URL, ROOT } = require('./helpers');

let db;

const counts = async () => {
  const { rows } = await db.query(`
    SELECT
      (SELECT count(*)::int FROM users) AS users,
      (SELECT count(*)::int FROM pediatricians) AS doctors,
      (SELECT count(*)::int FROM children) AS children,
      (SELECT count(*)::int FROM appointments) AS appointments,
      (SELECT count(*)::int FROM appointment_slots) AS slots,
      (SELECT count(*)::int FROM evaluations) AS evaluations,
      (SELECT count(*)::int FROM notifications) AS notifications,
      (SELECT count(*)::int FROM contact_messages) AS messages
  `);
  return rows[0];
};

before(async () => {
  await resetDatabase();
  runSeed();
  db = new Client({ connectionString: TEST_URL });
  await db.connect();
});

after(async () => { if (db) await db.end(); });

describe('Contenu attendu', () => {
  test('les quatre comptes de démonstration existent', async () => {
    const { rows } = await db.query(
      "SELECT email, role, status FROM users WHERE email IN ('admin@pedicare.dz','parent@pedicare.dz','amine.benali@pedicare.dz','secretaire@pedicare.dz') ORDER BY email",
    );
    assert.equal(rows.length, 4);
    const byEmail = Object.fromEntries(rows.map((row) => [row.email, row]));
    assert.equal(byEmail['admin@pedicare.dz'].role, 'ADMIN');
    assert.equal(byEmail['parent@pedicare.dz'].role, 'PARENT');
    assert.equal(byEmail['amine.benali@pedicare.dz'].role, 'PEDIATRE');
    assert.equal(byEmail['secretaire@pedicare.dz'].role, 'SECRETAIRE');
    rows.forEach((row) => assert.equal(row.status, 'ACTIVE'));
  });

  test('aucun mot de passe n’est stocké en clair', async () => {
    const { rows } = await db.query('SELECT password_hash FROM users');
    rows.forEach((row) => {
      assert.match(row.password_hash, /^\$2[aby]\$\d{2}\$/, 'un hash bcrypt est attendu');
      assert.ok(!row.password_hash.includes('Pedicare2026'));
    });
  });

  test('6 pédiatres actifs et 2 demandes en attente', async () => {
    const { rows } = await db.query("SELECT validation_status, count(*)::int AS n FROM pediatricians GROUP BY validation_status");
    const byStatus = Object.fromEntries(rows.map((row) => [row.validation_status, row.n]));
    assert.equal(byStatus.ACTIVE, 6);
    assert.equal(byStatus.PENDING, 2);
  });

  test('les rendez-vous de démonstration à codes fixes sont présents', async () => {
    const { rows } = await db.query(
      "SELECT code, status FROM appointments WHERE code LIKE 'PC-DEMO-%' ORDER BY code",
    );
    const codes = rows.map((row) => row.code);
    ['PC-DEMO-1Z9A', 'PC-DEMO-4K7M', 'PC-DEMO-6B3C', 'PC-DEMO-8T2Q'].forEach((code) => {
      assert.ok(codes.includes(code), `code manquant : ${code}`);
    });
  });

  test('l’annuaire contient au moins un avis par cabinet actif', async () => {
    const { rows } = await db.query(`
      SELECT p.user_id, count(e.id)::int AS reviews
        FROM pediatricians p LEFT JOIN evaluations e ON e.pediatrician_user_id = p.user_id
       WHERE p.validation_status = 'ACTIVE'
       GROUP BY p.user_id
    `);
    assert.ok(rows.length >= 6);
    rows.forEach((row) => assert.ok(row.reviews >= 1, 'chaque cabinet doit avoir un avis'));
  });

  test('aucun créneau futur n’est publié un jour de fermeture du cabinet', async () => {
    const range = await db.query('SELECT min(date) AS first, max(date) AS last FROM appointment_slots');
    const { first, last } = range.rows[0];
    const span = Math.round((new Date(last) - new Date(first)) / 86400000);
    assert.ok(span >= 18, `la fenêtre doit couvrir ~21 jours (reçu ${span})`);

    // Aucun créneau ne doit tomber un jour déclaré fermé pour ce cabinet.
    const { rows } = await db.query(`
      SELECT p.user_id, (extract(dow FROM sl.date)::int) AS dow, count(sl.id)::int AS n
        FROM appointment_slots sl
        JOIN pediatricians p ON p.user_id = sl.pediatrician_user_id
        JOIN schedules sch ON sch.pediatrician_user_id = p.user_id
                          AND sch.weekday = extract(dow FROM sl.date)::int
       WHERE sch.is_open = false
         AND sl.date >= CURRENT_DATE   -- l'historique de démo peut tomber un jour de repos
       GROUP BY p.user_id, dow
    `);
    assert.equal(rows.length, 0, `créneaux publiés un jour fermé : ${JSON.stringify(rows)}`);
  });

  test('chaque cabinet a au moins un jour de fermeture par semaine', async () => {
    const { rows } = await db.query(`
      SELECT pediatrician_user_id, count(*) FILTER (WHERE NOT is_open)::int AS closed
        FROM schedules GROUP BY pediatrician_user_id
    `);
    rows.forEach((row) => assert.ok(row.closed >= 1, 'un jour de repos hebdomadaire est attendu'));
  });

  test('les secrétaires sont rattachées à un cabinet', async () => {
    const { rows } = await db.query('SELECT pediatrician_user_id FROM secretaries');
    assert.ok(rows.length >= 2);
    rows.forEach((row) => assert.ok(row.pediatrician_user_id, 'rattachement obligatoire'));
  });

  test('les enfants ont une date de naissance cohérente avec leur parent', async () => {
    const { rows } = await db.query(`
      SELECT c.first_name, c.birth_date, u.email FROM children c JOIN users u ON u.id = c.parent_id
    `);
    assert.ok(rows.length >= 3);
    rows.forEach((row) => assert.ok(new Date(row.birth_date) < new Date()));
  });
});

describe('Idempotence', () => {
  test('rejouer le seed ne crée aucun doublon', async () => {
    const beforeCounts = await counts();
    runSeed();
    runSeed();
    const afterCounts = await counts();
    assert.deepEqual(afterCounts, beforeCounts);
  });

  test('rejouer le seed ne casse pas les identifiants des comptes', async () => {
    const before = await db.query("SELECT id, email FROM users ORDER BY email");
    runSeed();
    const afterRes = await db.query('SELECT id, email FROM users ORDER BY email');
    assert.deepEqual(afterRes.rows, before.rows);
  });
});

describe('Garde-fous', () => {
  test('le seed refuse de s’exécuter en production', async () => {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'prisma', 'seed.js')], {
      env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: TEST_URL },
      encoding: 'utf8',
    });
    assert.notEqual(result.status, 0);
    assert.match(`${result.stdout}${result.stderr}`, /refusé en production/i);
  });

  test('le seed signale explicitement qu’il s’agit de données fictives', () => {
    const output = execFileSync(process.execPath, [path.join(ROOT, 'prisma', 'seed.js')], {
      env: { ...process.env, DATABASE_URL: TEST_URL, NODE_ENV: 'test', BCRYPT_ROUNDS: '4' },
      encoding: 'utf8',
    });
    assert.match(output, /données fictives/i);
    assert.match(output, /non certifié/i);
  });
});
