'use strict';

/**
 * Rendez-vous : réservation réelle, machine à états, concurrence.
 * Le test de concurrence envoie N requêtes simultanées sur le MÊME créneau et
 * vérifie qu'une seule obtient 201 — les autres reçoivent 409.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { Client } = require('pg');
const { resetDatabase, runSeed, startServer, loginAs, DEMO, TEST_URL } = require('./helpers');

let ctx;
let parent;
let parent2;
let doctor;
let secretary;
let admin;
let doctorId;

const futureDate = (days) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};

/** Premier créneau libre d'un cabinet pour une date donnée. */
const firstOpenSlot = async (id, date) => {
  const res = await ctx.agent().get(`/pediatricians/${id}/availability?date=${date}`);
  return res.body.data.slots.find((slot) => slot.status === 'OPEN');
};

/**
 * Alloue un créneau libre unique pour un test : parcourt la fenêtre de 21 jours
 * et réserve mentalement (suite) la date utilisée pour éviter les collisions
 * entre tests. Aucun jour n'est codé en dur.
 */
let allocDay = 2;
let allocTimeIndex = 0;
const allocSlot = async () => {
  for (let guard = 0; guard < 40; guard += 1) {
    const date = futureDate(allocDay);
    // eslint-disable-next-line no-await-in-loop
    const availability = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${date}`);
    const open = (availability.body.data.slots || []).filter((slot) => slot.status === 'OPEN');
    if (open.length === 0) {
      allocDay = (allocDay % 19) + 2;
      allocTimeIndex = 0;
      continue; // jour fermé : passe au suivant
    }
    const slot = open[Math.min(allocTimeIndex, open.length - 1)];
    allocTimeIndex += 1;
    if (allocTimeIndex >= open.length) {
      allocDay = (allocDay % 19) + 2;
      allocTimeIndex = 0;
    }
    // eslint-disable-next-line no-await-in-loop
    const check = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${date}`);
    if (check.body.data.slots.some((s) => s.time === slot.time && s.status === 'OPEN')) {
      return { date, slot };
    }
  }
  throw new Error('Plus aucun créneau libre dans la fenêtre de test');
};

/**
 * Renvoie une date ouverte (non vendredi) avec créneaux libres, en partant de
 * `fromDay`. Évite de coder en dur un week-end ou un jour férié.
 */
const nextOpenDay = async (id, fromDay) => {
  for (let offset = fromDay; offset <= 20; offset += 1) {
    const date = futureDate(offset);
    // eslint-disable-next-line no-await-in-loop
    const slot = await firstOpenSlot(id, date);
    if (slot) return date;
  }
  throw new Error('Aucun jour ouvré trouvé dans la fenêtre de 21 jours');
};

before(async () => {
  await resetDatabase();
  runSeed();
  ctx = await startServer();
  parent = await loginAs(ctx, DEMO.parent);
  parent2 = await loginAs(ctx, DEMO.parent2);
  doctor = await loginAs(ctx, DEMO.doctor);
  secretary = await loginAs(ctx, DEMO.secretary);
  admin = await loginAs(ctx, DEMO.admin);
  doctorId = doctor.user.id;
});

after(async () => { if (ctx) await ctx.close(); });

describe('Disponibilités', () => {
  test('l’agenda public expose 7 jours de créneaux pour un cabinet', async () => {
    const res = await ctx.agent().get(`/pediatricians/${doctorId}/agenda?days=7`);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 7);
    assert.ok(res.body.data.some((day) => day.open.length > 0 || day.booked.length > 0));
  });

  test('le vendredi est fermé pour tous les cabinets', async () => {
    // Cherche un vendredi dans les 14 prochains jours.
    let friday = null;
    for (let i = 1; i <= 14; i += 1) {
      const date = new Date();
      date.setUTCDate(date.getUTCDate() + i);
      if (date.getUTCDay() === 5) { friday = date.toISOString().slice(0, 10); break; }
    }
    assert.ok(friday, 'un vendredi doit exister dans la fenêtre');
    const res = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${friday}`);
    assert.equal(res.body.data.slots.length, 0);
  });

  test('une date passée est rejetée pour la réservation', async () => {
    const res = await parent.client.post('/appointments', {
      pediatreId: doctorId, date: '2020-01-01', heure: '09:00', motif: 'Test',
    });
    assert.equal(res.status, 400);
  });

  test('une heure hors format est rejetée', async () => {
    const res = await parent.client.post('/appointments', {
      pediatreId: doctorId, date: futureDate(3), heure: '25:99',
    });
    assert.equal(res.status, 422);
  });
});

describe('Réservation', () => {
  test('un parent réserve un créneau libre : 201, code unique, statut en attente', async () => {
    const { date, slot } = await allocSlot();
    assert.ok(slot, 'un créneau libre est attendu');

    const res = await parent.client.post('/appointments', {
      pediatreId: doctorId, date, heure: slot.time, motif: 'Contrôle de croissance',
    });
    assert.equal(res.status, 201);
    const appt = res.body.data;
    assert.match(appt.code, /^PC-[A-Z0-9]{6}$/);
    assert.equal(appt.status, 'pending');
    assert.equal(appt.parentId, parent.user.id);
    assert.equal(appt.date, date);
    assert.equal(appt.heure, slot.time);
    assert.equal(appt.fee, 1500, 'le tarif vient du cabinet, pas du client');
  });

  test('le créneau passe à réservé et disparaît des disponibilités', async () => {
    const { date, slot } = await allocSlot();
    await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });

    const availability = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${date}`);
    const updated = availability.body.data.slots.find((s) => s.time === slot.time);
    assert.equal(updated.status, 'BOOKED');
  });

  test('réserver deux fois le même créneau : 409 SLOT_TAKEN', async () => {
    const { date, slot } = await allocSlot();
    const first = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(first.status, 201);
    const second = await parent2.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(second.status, 409);
    assert.equal(second.body.error.details.reason, 'SLOT_TAKEN');
  });

  test('un parent ne peut pas réserver pour l’enfant d’un autre', async () => {
    const othersChild = (await parent2.client.get('/children')).body.data[0];
    const { date, slot } = await allocSlot();
    const res = await parent.client.post('/appointments', {
      pediatreId: doctorId, date, heure: slot.time, enfantId: othersChild.id,
    });
    assert.equal(res.status, 403);
  });

  test('le client ne peut pas imposer un tarif ni un statut confirmé', async () => {
    const { date, slot } = await allocSlot();
    const res = await parent.client.post('/appointments', {
      pediatreId: doctorId, date, heure: slot.time, fee: 1, status: 'CONFIRMED',
    });
    assert.equal(res.status, 422, 'les champs inconnus sont refusés');
  });

  test('la secrétaire crée un rendez-vous pour son cabinet (statut confirmé)', async () => {
    const { date, slot } = await allocSlot();
    const res = await secretary.client.post('/appointments', {
      pediatreId: doctorId, date, heure: slot.time,
      childName: 'Rayan Hadj', parentName: 'Karim Hadj', phone: '0555102030', motif: 'Vaccination',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.status, 'confirmed');
    assert.equal(res.body.data.source, 'secretaire');
    assert.equal(res.body.data.secretaireId, secretary.user.id);
  });

  test('un secrétaire doit fournir le nom de l’enfant et du parent', async () => {
    const { date, slot } = await allocSlot();
    const res = await secretary.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(res.status, 400);
  });

  test('les notifications sont réellement créées pour le cabinet et le parent', async () => {
    const { date, slot } = await allocSlot();
    const before = await doctor.client.get('/notifications/unread-count');
    const created = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(created.status, 201);
    const afterRes = await doctor.client.get('/notifications/unread-count');
    assert.equal(afterRes.body.data.unread, before.body.data.unread + 1);

    const parentNotifs = await parent.client.get('/notifications?pageSize=5');
    assert.ok(parentNotifs.body.data.some((n) => n.message.includes(created.body.data.code)));
  });
});

describe('Transitions de statut', () => {
  let appt;

  before(async () => {
    const { date, slot } = await allocSlot();
    const res = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    appt = res.body.data;
  });

  test('pending → confirmed par le pédiatre', async () => {
    const res = await doctor.client.patch(`/appointments/${appt.id}/status`, { status: 'CONFIRMED' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'confirmed');
  });

  test('transition invalide confirmed → pending refusée (409)', async () => {
    const res = await doctor.client.patch(`/appointments/${appt.id}/status`, { status: 'PENDING' });
    assert.equal(res.status, 409);
    assert.match(res.body.error.message, /Transition impossible/i);
  });

  test('confirmed → completed horodate la consultation', async () => {
    const res = await doctor.client.patch(`/appointments/${appt.id}/status`, { status: 'COMPLETED' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'completed');
    assert.ok(res.body.data.completedAt);
  });

  test('un rendez-vous terminé ne peut plus être annulé (409)', async () => {
    const res = await parent.client.post(`/appointments/${appt.id}/cancel`, { reason: 'trop tard' });
    assert.equal(res.status, 409);
  });

  test('un parent ne peut pas confirmer lui-même un rendez-vous (403)', async () => {
    const { date, slot } = await allocSlot();
    const created = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    const res = await parent.client.patch(`/appointments/${created.body.data.id}/status`, { status: 'CONFIRMED' });
    assert.equal(res.status, 403);
  });

  test('l’annulation libère le créneau pour un autre parent', async () => {
    const { date, slot } = await allocSlot();
    const created = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(created.status, 201);

    const cancelled = await parent.client.post(`/appointments/${created.body.data.id}/cancel`, { reason: 'empêchement' });
    assert.equal(cancelled.status, 200);
    assert.equal(cancelled.body.data.status, 'cancelled');

    const availability = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${date}`);
    const freed = availability.body.data.slots.find((s) => s.time === slot.time);
    assert.equal(freed.status, 'OPEN', 'le créneau doit redevenir libre');

    const rebooked = await parent2.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });
    assert.equal(rebooked.status, 201);
  });

  test('la reprogrammation déplace le rendez-vous et libère l’ancien créneau', async () => {
    const { date, slot } = await allocSlot();
    const created = await parent.client.post('/appointments', { pediatreId: doctorId, date, heure: slot.time });

    const target = await allocSlot();
    const date2 = target.date;
    const slot2 = target.slot;
    const moved = await parent.client.patch(`/appointments/${created.body.data.id}/reschedule`, {
      date: date2, heure: slot2.time,
    });
    assert.equal(moved.status, 200);
    assert.equal(moved.body.data.date, date2);
    assert.equal(moved.body.data.heure, slot2.time);
    assert.equal(moved.body.data.status, 'pending');

    const availability = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${date}`);
    assert.equal(availability.body.data.slots.find((s) => s.time === slot.time).status, 'OPEN');
  });
});

describe('Concurrence', () => {
  test('10 réservations simultanées sur un créneau : une seule réussit', async () => {
    const { date, slot } = await allocSlot();
    assert.ok(slot, 'créneau libre attendu');

    // 10 requêtes réellement parallèles (pool pg suffisant).
    const pairs = await Promise.all(Array.from({ length: 5 }, async () => [
      (await loginAs(ctx, DEMO.parent)).client,
      (await loginAs(ctx, DEMO.parent2)).client,
    ]));
    const clients = pairs.flat();

    const attempts = await Promise.all(clients.map((client) => client.post('/appointments', {
      pediatreId: doctorId, date, heure: slot.time, motif: 'Requête concurrente',
    })));

    const created = attempts.filter((res) => res.status === 201);
    const conflicts = attempts.filter((res) => res.status === 409);
    assert.equal(created.length, 1, `attendu 1 succès, reçu ${created.length}`);
    assert.equal(conflicts.length, attempts.length - 1);
    conflicts.forEach((res) => assert.equal(res.body.error.details.reason, 'SLOT_TAKEN'));

    // Vérification directe en base : une seule ligne active.
    const db = new Client({ connectionString: TEST_URL });
    await db.connect();
    const { rows } = await db.query(
      `SELECT count(*)::int AS total FROM appointments
        WHERE pediatrician_user_id = $1 AND date = $2 AND time = $3
          AND status IN ('PENDING','CONFIRMED','COMPLETED','NO_SHOW')`,
      [doctorId, date, slot.time],
    );
    await db.end();
    assert.equal(rows[0].total, 1, 'la base ne doit contenir qu’un seul rendez-vous actif');
  });

  test('deux créneaux différents peuvent être réservés simultanément', async () => {
    // Trouve un jour disposant d’au moins deux créneaux libres.
    let date = null;
    let open = [];
    for (let offset = 2; offset <= 20 && open.length < 2; offset += 1) {
      const candidate = futureDate(offset);
      // eslint-disable-next-line no-await-in-loop
      const availability = await ctx.agent().get(`/pediatricians/${doctorId}/availability?date=${candidate}`);
      const free = availability.body.data.slots.filter((s) => s.status === 'OPEN');
      if (free.length >= 2) { date = candidate; open = free.slice(0, 2); }
    }
    assert.ok(date && open.length === 2, 'un jour avec deux créneaux libres est requis');

    const [first, second] = await Promise.all([
      parent.client.post('/appointments', { pediatreId: doctorId, date, heure: open[0].time }),
      parent2.client.post('/appointments', { pediatreId: doctorId, date, heure: open[1].time }),
    ]);
    assert.equal(first.status, 201);
    assert.equal(second.status, 201);
  });
});

describe('Lisibilité par rôle', () => {
  test('l’administrateur voit tous les rendez-vous', async () => {
    const res = await admin.client.get('/appointments?pageSize=100');
    assert.equal(res.status, 200);
    assert.ok(res.body.pagination.total >= 30);
  });

  test('l’agenda du jour est réservé au personnel', async () => {
    const forbidden = await parent.client.get('/appointments/day');
    assert.equal(forbidden.status, 403);
    const ok = await secretary.client.get('/appointments/day');
    assert.equal(ok.status, 200);
    assert.ok(Array.isArray(ok.body.data));
  });

  test('la pagination et les filtres sont appliqués', async () => {
    const res = await admin.client.get('/appointments?pageSize=2&page=2&status=CONFIRMED');
    assert.equal(res.body.data.length <= 2, true);
    assert.equal(res.body.pagination.page, 2);
    assert.equal(res.body.pagination.pageSize, 2);
    res.body.data.forEach((appt) => assert.equal(appt.status, 'confirmed'));
  });

  test('un filtre de statut invalide est rejeté', async () => {
    const res = await admin.client.get('/appointments?status=N_IMPORTE_QUOI');
    assert.equal(res.status, 400);
  });
});
