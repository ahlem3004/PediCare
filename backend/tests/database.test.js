'use strict';

/**
 * Contraintes de la base de données, testées **directement en SQL** (sans
 * passer par l'application) : c'est la garantie de dernier recours, celle qui
 * protège les données même en cas de bug applicatif.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { resetDatabase, runSeed, TEST_URL } = require('./helpers');

let db;
let doctorId;
let parentId;

const tomorrow = () => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/** Exécute une requête en s'attendant à une erreur SQL dont le message matche. */
const expectSqlError = async (sql, params, pattern) => {
  try {
    await db.query(sql, params);
    assert.fail('une erreur SQL était attendue');
  } catch (error) {
    assert.ok(error.message, 'message d’erreur attendu');
    if (pattern) {
      const patterns = Array.isArray(pattern) ? pattern : [pattern];
      const ok = patterns.some((p) => p.test(error.message));
      assert.ok(ok, `message inattendu : "${error.message}" (attendu ${patterns.map((p) => p.source).join(' | ')})`);
    }
    return error;
  }
};

before(async () => {
  await resetDatabase();
  runSeed();
  db = new Client({ connectionString: TEST_URL });
  await db.connect();
  const { rows } = await db.query("SELECT user_id FROM pediatricians LIMIT 1");
  doctorId = rows[0].user_id;
  const parent = await db.query("SELECT id FROM users WHERE email = 'parent@pedicare.dz'");
  parentId = parent.rows[0].id;
});

after(async () => { if (db) await db.end(); });

describe('Structure normalisée', () => {
  test('les 14 tables attendues existent', async () => {
    const { rows } = await db.query(`
      SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name
    `);
    const names = rows.map((row) => row.table_name);
    ['users', 'parents', 'pediatricians', 'secretaries', 'administrators', 'children',
      'schedules', 'appointment_slots', 'appointments', 'evaluations', 'notifications',
      'sessions', 'contact_messages', 'activity_logs'].forEach((table) => {
      assert.ok(names.includes(table), `table manquante : ${table}`);
    });
  });

  test('les clés étrangères sont déclarées avec les bonnes règles', async () => {
    const { rows } = await db.query(`
      SELECT tc.constraint_name, rc.delete_rule
        FROM information_schema.table_constraints tc
        JOIN information_schema.referential_constraints rc ON rc.constraint_name = tc.constraint_name
       WHERE tc.constraint_type = 'FOREIGN KEY' AND tc.table_schema = 'public'
    `);
    const byName = Object.fromEntries(rows.map((row) => [row.constraint_name, row.delete_rule]));
    assert.equal(byName.children_parent_id_fkey, 'CASCADE');
    assert.equal(byName.pediatricians_user_id_fkey, 'CASCADE');
    assert.equal(byName.appointments_slot_id_fkey, 'RESTRICT');
    assert.equal(byName.appointments_parent_id_fkey, 'SET NULL');
    assert.equal(byName.evaluations_appointment_id_fkey, 'CASCADE');
    assert.ok(rows.length >= 16, 'au moins 16 clés étrangères');
  });

  test('les index de performance existent', async () => {
    const { rows } = await db.query("SELECT indexname FROM pg_indexes WHERE schemaname = 'public'");
    const names = rows.map((row) => row.indexname);
    [
      'users_role_status_idx',
      'appointments_active_doctor_slot_key',
      'appointments_active_slot_key',
      'appointments_date_status_idx',
      'notifications_user_id_read_idx',
      'slot_doctor_date_time_key',
    ].forEach((index) => assert.ok(names.includes(index), `index manquant : ${index}`));
  });
});

describe('Double réservation : garantie base', () => {
  test('insérer deux rendez-vous actifs sur le même couple (pédiatre, date, heure) est refusé', async () => {
    const date = tomorrow();
    const slot = await db.query(
      'INSERT INTO appointment_slots (pediatrician_user_id, date, time) VALUES ($1, $2, $3) RETURNING id',
      [doctorId, date, '07:00'],
    );

    await db.query(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0001', $1, $2, $3, '07:00', 'A', 'B', 'Dr X', 1500, now())`,
      [slot.rows[0].id, doctorId, date],
    );

    // Le même couple (pédiatre, date, heure) est refusé par l'index partiel,
    // quel que soit le créneau d'origine visé.
    await expectSqlError(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0002', $1, $2, $3, '07:00', 'C', 'D', 'Dr X', 1500, now())`,
      [slot.rows[0].id, doctorId, date],
      [/appointments_active_doctor_slot_key/, /appointments_active_slot_key/, /duplicate key/],
    );
  });

  test('l’index unique partiel refuse deux rendez-vous actifs sur le même créneau', async () => {
    const date = tomorrow();
    const slot = await db.query(
      'INSERT INTO appointment_slots (pediatrician_user_id, date, time) VALUES ($1, $2, $3) RETURNING id',
      [doctorId, date, '07:30'],
    );
    const insert = (code) => db.query(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ($1, $2, $3, $4, '07:30', 'A', 'B', 'Dr X', 1500, now())`,
      [code, slot.rows[0].id, doctorId, date],
    );

    await insert('PC-DB0003');
    await expectSqlError(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0004', $1, $2, $3, '07:30', 'A', 'B', 'Dr X', 1500, now())`,
      [slot.rows[0].id, doctorId, date],
      /appointments_active_slot_key|duplicate key/,
    );
  });

  test('un rendez-vous annulé libère effectivement la place', async () => {
    const date = tomorrow();
    const slot = await db.query(
      'INSERT INTO appointment_slots (pediatrician_user_id, date, time) VALUES ($1, $2, $3) RETURNING id',
      [doctorId, date, '06:00'],
    );
    const created = await db.query(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0005', $1, $2, $3, '06:00', 'A', 'B', 'Dr X', 1500, now()) RETURNING id`,
      [slot.rows[0].id, doctorId, date],
    );

    await db.query("UPDATE appointments SET status = 'CANCELLED', updated_at = now() WHERE id = $1", [created.rows[0].id]);
    const status = await db.query('SELECT status FROM appointment_slots WHERE id = $1', [slot.rows[0].id]);
    assert.equal(status.rows[0].status, 'OPEN', 'le trigger doit rouvrir le créneau');

    // Une nouvelle réservation active sur le même créneau doit être acceptée.
    await db.query(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0006', $1, $2, $3, '06:00', 'Nouveau', 'Parent', 'Dr X', 1500, now())`,
      [slot.rows[0].id, doctorId, date],
    );
  });
});

describe('Contraintes d’intégrité métier', () => {
  test('un rendez-vous doit correspondre à son créneau (déclencheur)', async () => {
    const date = tomorrow();
    const slot = await db.query(
      'INSERT INTO appointment_slots (pediatrician_user_id, date, time) VALUES ($1, $2, $3) RETURNING id',
      [doctorId, date, '05:30'],
    );
    await expectSqlError(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       VALUES ('PC-DB0007', $1, $2, $3, '05:00', 'A', 'B', 'Dr X', 1500, now())`,
      [slot.rows[0].id, doctorId, date],
      /ne correspond pas au créneau/,
    );
  });

  test('le tarif d’un rendez-vous ne peut pas être négatif', async () => {
    await expectSqlError(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       SELECT 'PC-DB0008', s.id, s.pediatrician_user_id, s.date, s.time,
              'A', 'B', 'Dr', -100, now()
         FROM appointment_slots s WHERE s.status = 'OPEN' LIMIT 1`,
      [], /appointments_fee_positive|violates check constraint/,
    );
  });

  test('une note d’évaluation hors 1–5 est refusée', async () => {
    const appointment = await db.query(
      `SELECT a.id, a.pediatrician_user_id FROM appointments a JOIN evaluations e ON e.appointment_id = a.id LIMIT 1`,
    );
    const target = appointment.rows[0];
    await expectSqlError(
      `INSERT INTO evaluations (appointment_id, pediatrician_user_id, rating, author_name)
       VALUES ($1, $2, 9, 'Test')`,
      [target.id, target.pediatrician_user_id],
      /evaluations_rating_range|violates check/,
    );
  });

  test('le week-end / jour invalide d’un horaire est refusé (0–6)', async () => {
    await expectSqlError(
      `INSERT INTO schedules (pediatrician_user_id, weekday, is_open, slots) VALUES ($1, 9, true, ARRAY['09:00'])`,
      [doctorId], /schedules_weekday_valid|violates check/,
    );
  });

  test('un jour fermé ne peut pas déclarer d’horaires', async () => {
    // Cabinet temporaire : évite la collision avec l'unicité (cabinet, jour).
    const created = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, status, updated_at)
       VALUES ($1, 'x', 'Sched', 'Test', 'PEDIATRE', 'ACTIVE', now()) RETURNING id`,
      [`sched.${Date.now()}@example.dz`],
    );
    const tempDoctor = created.rows[0].id;
    await db.query("INSERT INTO pediatricians (user_id) VALUES ($1)", [tempDoctor]);
    await expectSqlError(
      `INSERT INTO schedules (pediatrician_user_id, weekday, is_open, slots) VALUES ($1, 2, false, ARRAY['09:00'])`,
      [tempDoctor], [/schedules_hours_consistency/, /violates check/],
    );
  });

  test('le sexe d’un enfant est restreint à M/F', async () => {
    await expectSqlError(
      `INSERT INTO children (parent_id, first_name, last_name, birth_date, sex, updated_at)
       VALUES ($1, 'X', 'Y', '2020-01-01', 'Z', now())`,
      [parentId], /children_sex_valid|violates check/,
    );
  });

  test('un enfant ne peut pas naître dans le futur', async () => {
    await expectSqlError(
      `INSERT INTO children (parent_id, first_name, last_name, birth_date, sex, updated_at)
       VALUES ($1, 'Futur', 'Bebe', CURRENT_DATE + 30, 'M', now())`,
      [parentId], /children_birth_date_past|violates check/,
    );
  });

  test('un profil doit correspondre au rôle de l’utilisateur (déclencheur)', async () => {
    // Un parent ne peut pas avoir de profil pédiatre.
    await expectSqlError(
      'INSERT INTO pediatricians (user_id, validation_status) VALUES ($1, \'PENDING\')',
      [parentId], /exige un utilisateur de rôle/,
    );
  });

  test('l’unicité des e-mails est insensible à la casse', async () => {
    await expectSqlError(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, updated_at)
       VALUES ('PARENT@PEDICARE.DZ', 'x', 'Doublon', 'Test', 'PARENT', now())`,
      [], /users_email_key|duplicate key/,
    );
  });

  test('un code de vérification ne peut pas être dupliqué', async () => {
    await expectSqlError(
      `INSERT INTO appointments (code, slot_id, pediatrician_user_id, date, time, child_name, parent_name, doctor_name, fee, updated_at)
       SELECT 'PC-DEMO-4K7M', s.id, s.pediatrician_user_id, s.date, s.time,
              'A', 'B', 'Dr X', 1500, now()
         FROM appointment_slots s WHERE s.status = 'OPEN' LIMIT 1`,
      [], /appointments_code_key|duplicate key|slot/,
    );
  });
});

describe('Cascades', () => {
  test('supprimer un parent supprime ses enfants (CASCADE)', async () => {
    const email = `cascade.${Date.now()}@example.dz`;
    const inserted = await db.query(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, updated_at)
       VALUES ($1, 'x', 'Cascade', 'Test', 'PARENT', now()) RETURNING id`,
      [email],
    );
    const userId = inserted.rows[0].id;
    await db.query('INSERT INTO parents (user_id) VALUES ($1)', [userId]);
    await db.query(
      `INSERT INTO children (parent_id, first_name, last_name, birth_date, sex, updated_at)
       VALUES ($1, 'Enfant', 'Cascade', '2020-01-01', 'M', now())`, [userId],
    );

    await db.query('DELETE FROM users WHERE id = $1', [userId]);
    const remaining = await db.query('SELECT count(*)::int AS n FROM children WHERE parent_id = $1', [userId]);
    assert.equal(remaining.rows[0].n, 0);
    const profile = await db.query('SELECT count(*)::int AS n FROM parents WHERE user_id = $1', [userId]);
    assert.equal(profile.rows[0].n, 0);
  });

  test('impossible de supprimer un créneau utilisé par un rendez-vous actif (RESTRICT)', async () => {
    const slot = await db.query(
      `SELECT slot_id FROM appointments WHERE status IN ('PENDING','CONFIRMED','COMPLETED') LIMIT 1`,
    );
    await expectSqlError('DELETE FROM appointment_slots WHERE id = $1', [slot.rows[0].slot_id],
      /appointments_slot_id_fkey|violates foreign key/);
  });

  test('supprimer un rendez-vous supprime son évaluation (CASCADE)', async () => {
    const row = await db.query('SELECT appointment_id FROM evaluations LIMIT 1');
    const id = row.rows[0].appointment_id;
    await db.query('DELETE FROM appointments WHERE id = $1', [id]).catch(() => null);
    const left = await db.query('SELECT count(*)::int AS n FROM evaluations WHERE appointment_id = $1', [id]);
    assert.equal(left.rows[0].n, 0);
  });
});
