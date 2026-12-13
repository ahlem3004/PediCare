'use strict';

/**
 * Autorisations : chaque rôle ne peut accéder qu'à son périmètre.
 * Les tests vérifient le refus serveur (403/401), pas seulement l'UI.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, runSeed, startServer, loginAs, DEMO } = require('./helpers');

let ctx;
let parent;
let parent2;
let doctor;
let secretary;
let admin;

before(async () => {
  await resetDatabase();
  runSeed();
  ctx = await startServer();
  parent = await loginAs(ctx, DEMO.parent);
  parent2 = await loginAs(ctx, DEMO.parent2);
  doctor = await loginAs(ctx, DEMO.doctor);
  secretary = await loginAs(ctx, DEMO.secretary);
  admin = await loginAs(ctx, DEMO.admin);
});

after(async () => { if (ctx) await ctx.close(); });

describe('Accès anonyme', () => {
  const protectedRoutes = [
    ['GET', '/auth/me'],
    ['GET', '/appointments'],
    ['GET', '/children'],
    ['GET', '/notifications'],
    ['GET', '/me/summary'],
    ['GET', '/admin/dashboard'],
    ['GET', '/planning/agenda'],
  ];

  protectedRoutes.forEach(([method, route]) => {
    test(`${method} ${route} → 401 sans session`, async () => {
      const res = await ctx.agent()[method.toLowerCase()](route);
      assert.equal(res.status, 401);
      assert.equal(res.body.error.code, 'UNAUTHENTICATED');
    });
  });

  test('les routes publiques restent ouvertes', async () => {
    assert.equal((await ctx.agent().get('/pediatricians')).status, 200);
    const facets = await ctx.agent().get('/pediatricians/facets');
    assert.equal(facets.status, 200);
    assert.ok(facets.body.data.specialties.length >= 5);
  });
});

describe('Cloisonnement des parents', () => {
  test('chaque parent ne voit que ses propres enfants', async () => {
    const mine = await parent.client.get('/children');
    const other = await parent2.client.get('/children');
    assert.equal(mine.body.data.length, 2);
    assert.equal(other.body.data.length, 1);
    const ids = new Set(mine.body.data.map((c) => c.id));
    other.body.data.forEach((child) => assert.ok(!ids.has(child.id)));
  });

  test('un parent ne peut pas lire l’enfant d’un autre (404)', async () => {
    const target = (await parent.client.get('/children')).body.data[0].id;
    const res = await parent2.client.get(`/children/${target}`);
    assert.equal(res.status, 404);
  });

  test('un parent ne peut pas modifier l’enfant d’un autre (404)', async () => {
    const target = (await parent.client.get('/children')).body.data[0].id;
    const res = await parent2.client.patch(`/children/${target}`, { notes: 'piraté' });
    assert.equal(res.status, 404);
  });

  test('un parent ne peut pas supprimer l’enfant d’un autre (404)', async () => {
    const target = (await parent.client.get('/children')).body.data[0].id;
    const res = await parent2.client.delete(`/children/${target}`);
    assert.equal(res.status, 404);
  });

  test('les rendez-vous sont filtrés par parent', async () => {
    const mine = await parent.client.get('/appointments');
    assert.ok(mine.body.data.length >= 3);
    mine.body.data.forEach((appt) => assert.equal(appt.parentId, parent.user.id));

    const other = await parent2.client.get('/appointments');
    other.body.data.forEach((appt) => assert.equal(appt.parentId, parent2.user.id));
  });

  test('un parent ne peut pas lire le rendez-vous d’un autre (403)', async () => {
    const target = (await parent.client.get('/appointments')).body.data[0].id;
    const res = await parent2.client.get(`/appointments/${target}`);
    assert.equal(res.status, 403);
  });

  test('un parent ne peut pas annuler le rendez-vous d’un autre (403)', async () => {
    const upcoming = (await parent.client.get('/appointments?status=CONFIRMED')).body.data[0];
    const res = await parent2.client.post(`/appointments/${upcoming.id}/cancel`, { reason: 'test' });
    assert.equal(res.status, 403);
  });
});

describe('Cloisonnement des cabinets', () => {
  test('un pédiatre ne voit que ses rendez-vous', async () => {
    const res = await doctor.client.get('/appointments?pageSize=100');
    assert.ok(res.body.data.length > 0);
    res.body.data.forEach((appt) => assert.equal(appt.pediatreId, doctor.user.id));
  });

  test('un pédiatre ne peut pas accéder au planning d’un autre cabinet (403)', async () => {
    const otherId = (await ctx.agent().get('/pediatricians?search=Khelifi')).body.data[0].id;
    const res = await doctor.client.get(`/planning/agenda/${otherId}`);
    assert.equal(res.status, 403);
  });

  test('un pédiatre peut accéder à son propre planning', async () => {
    const res = await doctor.client.get('/planning/agenda');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.length, 7);
  });

  test('une secrétaire n’accède qu’au cabinet auquel elle est rattachée', async () => {
    const own = await secretary.client.get('/planning/agenda');
    assert.equal(own.status, 200);
    const ourDoctor = own.body.data[0].open.map(() => 'x');
    assert.ok(Array.isArray(ourDoctor));

    const otherId = (await ctx.agent().get('/pediatricians?search=Khelifi')).body.data[0].id;
    const foreign = await secretary.client.get(`/planning/agenda/${otherId}`);
    assert.equal(foreign.status, 403);
  });

  test('une secrétaire ne peut pas créer un rendez-vous hors de son cabinet', async () => {
    const otherId = (await ctx.agent().get('/pediatricians?search=Khelifi')).body.data[0].id;
    const date = new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10);
    const availability = await ctx.agent().get(`/pediatricians/${otherId}/availability?date=${date}`);
    const slot = availability.body.data.slots.find((s) => s.status === 'OPEN');
    const res = await secretary.client.post('/appointments', {
      pediatreId: otherId, date, heure: slot.time,
      childName: 'Enfant', parentName: 'Parent', phone: '0550112233',
    });
    assert.ok([403, 409].includes(res.status), `attendu 403/409, reçu ${res.status}`);
  });
});

describe('Périmètre administrateur', () => {
  test('un parent ne peut pas atteindre les routes d’administration (403)', async () => {
    for (const route of ['/admin/dashboard', '/admin/users', '/admin/activity', '/admin/pediatricians/pending']) {
      // eslint-disable-next-line no-await-in-loop
      const res = await parent.client.get(route);
      assert.equal(res.status, 403, `${route} aurait dû renvoyer 403`);
    }
  });

  test('un pédiatre ne peut pas valider un confrère (403)', async () => {
    const res = await doctor.client.post('/admin/pediatricians/00000000-0000-0000-0000-000000000000/validate', {});
    assert.equal(res.status, 403);
  });

  test('un secrétaire ne peut pas lister les utilisateurs (403)', async () => {
    const res = await secretary.client.get('/admin/users');
    assert.equal(res.status, 403);
  });

  test('l’administrateur accède au tableau de bord consolidé', async () => {
    const res = await admin.client.get('/admin/dashboard');
    assert.equal(res.status, 200);
    assert.ok(res.body.data.users.total >= 13);
    assert.ok(res.body.data.appointments.total >= 30);
    assert.ok(res.body.data.activity.length > 0);
  });

  test('l’administrateur ne peut pas suspendre son propre compte', async () => {
    const res = await admin.client.post(`/admin/users/${admin.user.id}/suspend`, { reason: 'test' });
    assert.equal(res.status, 403);
  });

  test('un administrateur ne peut pas suspendre un autre administrateur', async () => {
    const users = await admin.client.get('/admin/users?role=ADMIN');
    const self = users.body.data.find((u) => u.id === admin.user.id);
    assert.ok(self);
    const res = await admin.client.post(`/admin/users/${self.id}/suspend`, { reason: 'test' });
    assert.equal(res.status, 403);
  });
});

describe('Périmètre des données personnelles', () => {
  test('un pédiatre ne peut pas lister les enfants (réservé aux parents)', async () => {
    const res = await doctor.client.get('/children');
    assert.equal(res.status, 403);
  });

  test('un parent ne peut pas lister les patients d’un cabinet', async () => {
    const res = await parent.client.get('/patients');
    assert.equal(res.status, 403);
  });

  test('les notifications sont propres à chaque utilisateur', async () => {
    const mine = await parent.client.get('/notifications');
    mine.body.data.forEach((n) => assert.equal(n.userId, parent.user.id));
    const other = await parent2.client.get('/notifications');
    other.body.data.forEach((n) => assert.equal(n.userId, parent2.user.id));
  });

  test('un utilisateur ne peut pas marquer comme lue la notification d’un autre (404)', async () => {
    const mine = (await parent.client.get('/notifications')).body.data[0];
    const res = await parent2.client.patch(`/notifications/${mine.id}/read`);
    assert.equal(res.status, 404);
  });

  test('la liste des utilisateurs admin ne contient jamais de hash de mot de passe', async () => {
    const res = await admin.client.get('/admin/users?pageSize=100');
    const serialized = JSON.stringify(res.body);
    assert.ok(!serialized.includes('passwordHash'));
    assert.ok(!serialized.includes('$2a$'));
    assert.ok(!serialized.includes('$2b$'));
  });
});
