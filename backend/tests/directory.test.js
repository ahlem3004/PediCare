'use strict';

/**
 * Annuaire public, pagination, tri, filtres et fiches cabinet.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, runSeed, startServer } = require('./helpers');

let ctx;
let dir;

const qs = (params) => new URLSearchParams(params).toString();
// Contrat réel de l'API : { data: [...], pagination: {...}, filters: {...} }
const items = (body) => body.data;
const pagination = (body) => body.pagination;
const doctorName = (item) => item.fullName;

before(async () => {
  await resetDatabase();
  runSeed();
  ctx = await startServer();
  dir = ctx.agent();
});

after(async () => { if (ctx) await ctx.close(); });

describe('Annuaire public', () => {
  test('GET /pediatricians est accessible sans authentification', async () => {
    const res = await dir.get('/pediatricians');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(items(res.body)));
  });

  test('seuls les cabinets validés apparaissent', async () => {
    const res = await dir.get(`/pediatricians?${qs({ pageSize: 48 })}`);
    const names = items(res.body).map(doctorName);
    assert.equal(names.length, 6, `6 cabinets attendus, reçu ${names.length}`);
    items(res.body).forEach((item) => {
      assert.ok(!/mourad|pending/i.test(JSON.stringify(item)), 'cabinet non validé exposé');
    });
  });

  test('la réponse ne fuite aucune donnée sensible', async () => {
    const res = await dir.get(`/pediatricians?${qs({ pageSize: 48 })}`);
    const raw = JSON.stringify(res.body);
    ['passwordHash', 'password_hash', 'email', 'token', 'session'].forEach((needle) => {
      assert.ok(!raw.includes(needle), `champ sensible exposé : ${needle}`);
    });
  });

  test('la pagination est cohérente et bornée', async () => {
    const page1 = await dir.get(`/pediatricians?${qs({ page: 1, pageSize: 2, sort: 'name' })}`);
    const page2 = await dir.get(`/pediatricians?${qs({ page: 2, pageSize: 2, sort: 'name' })}`);
    assert.equal(page1.status, 200);
    assert.equal(items(page1.body).length, 2);
    assert.equal(pagination(page1.body).page, 1);
    assert.equal(pagination(page1.body).total, 6);
    assert.equal(pagination(page1.body).totalPages, 3);

    const page1Ids = items(page1.body).map((item) => item.id);
    const page2Ids = items(page2.body).map((item) => item.id);
    assert.deepEqual(page1Ids.filter((id) => page2Ids.includes(id)), [], 'pages qui se chevauchent');
  });

  test('une taille de page hors bornes est refusée', async () => {
    const tooBig = await dir.get(`/pediatricians?${qs({ pageSize: 1000 })}`);
    assert.equal(tooBig.status, 422, 'pageSize > 100 doit être rejeté');

    const max = await dir.get(`/pediatricians?${qs({ pageSize: 100 })}`);
    assert.equal(max.status, 200);
    assert.ok(pagination(max.body).pageSize <= 48, 'le service plafonne à 48 par page');
  });

  test('les paramètres invalides sont rejetés en 422', async () => {
    const res = await dir.get(`/pediatricians?${qs({ page: 0 })}`);
    assert.equal(res.status, 422, 'une page 0 doit être rejetée');
  });

  test('le tri par nom est sensible à l’ordre alphabétique', async () => {
    const res = await dir.get(`/pediatricians?${qs({ sort: 'name' })}`);
    const lastNames = items(res.body).map((item) => item.lastName);
    const sorted = [...lastNames].sort((a, b) => a.localeCompare(b, 'fr'));
    assert.deepEqual(lastNames, sorted, 'tri par nom de famille attendu');
  });

  test('le tri par tarif croissant est respecté', async () => {
    const res = await dir.get(`/pediatricians?${qs({ sort: 'fee' })}`);
    assert.equal(res.status, 200);
    const fees = items(res.body).map((item) => item.fee);
    const sorted = [...fees].sort((a, b) => a - b);
    assert.deepEqual(fees, sorted);
  });

  test('un tri inconnu est refusé (pas d’injection de clause)', async () => {
    const res = await dir.get(`/pediatricians?${qs({ sort: '; DROP TABLE users' })}`);
    assert.equal(res.status, 422);
  });

  test('le filtre par spécialité réduit effectivement le résultat', async () => {
    const all = await dir.get(`/pediatricians?${qs({ pageSize: 48 })}`);
    const specialty = items(all.body)[0].specialty;
    const filtered = await dir.get(`/pediatricians?${qs({ specialty })}`);
    assert.equal(filtered.status, 200);
    assert.ok(items(filtered.body).length >= 1);
    items(filtered.body).forEach((item) => assert.equal(item.specialty, specialty));
  });

  test('la recherche textuelle trouve un cabinet par son nom', async () => {
    const all = await dir.get(`/pediatricians?${qs({ pageSize: 48 })}`);
    const target = items(all.body)[0];
    const name = doctorName(target);
    const term = name.split(' ').slice(-1)[0];
    const found = await dir.get(`/pediatricians?${qs({ search: term })}`);
    assert.equal(found.status, 200);
    assert.ok(items(found.body).some((item) => doctorName(item) === name));
  });

  test('GET /pediatricians/facets expose les valeurs du filtre', async () => {
    const res = await dir.get('/pediatricians/facets');
    assert.equal(res.status, 200);
    assert.ok(Array.isArray(res.body.data.specialties));
    assert.ok(Array.isArray(res.body.data.districts));
    assert.ok(res.body.data.specialties.length > 0);
  });

  test('une fiche cabinet valide renvoie le détail et les avis', async () => {
    const list = await dir.get(`/pediatricians?${qs({ pageSize: 1 })}`);
    const id = items(list.body)[0].id;
    const detail = await dir.get(`/pediatricians/${id}`);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.data.id, id);
    assert.ok(!JSON.stringify(detail.body).includes('passwordHash'));

    const reviews = await dir.get(`/pediatricians/${id}/evaluations`);
    assert.equal(reviews.status, 200);
    assert.ok(Array.isArray(reviews.body.data.items ?? reviews.body.data));
  });

  test('une fiche inexistante renvoie 404 et non une erreur 500', async () => {
    const res = await dir.get('/pediatricians/11111111-1111-1111-1111-111111111111');
    assert.equal(res.status, 404);
  });

  test('un identifiant mal formé renvoie 400 ou 404, jamais 500', async () => {
    const res = await dir.get('/pediatricians/pas-un-uuid');
    assert.equal(res.status, 400, 'un UUID malformé doit être rejeté proprement');
  });

  test('un cabinet non validé n’a pas de fiche publique', async () => {
    const res = await dir.get('/pediatricians/22222222-2222-2222-2222-222222222222');
    assert.equal(res.status, 404);
  });

  test('l’agenda public ne révèle pas les noms des patients', async () => {
    const list = await dir.get(`/pediatricians?${qs({ pageSize: 1 })}`);
    const id = items(list.body)[0].id;
    const res = await dir.get(`/pediatricians/${id}/agenda`);
    assert.equal(res.status, 200);
    const raw = JSON.stringify(res.body);
    ['childName', 'parentName', 'telephone', 'Amina Bouzidi', 'Yacine Bouzidi'].forEach((needle) => {
      assert.ok(!raw.includes(needle), `donnée patient exposée : ${needle}`);
    });
  });

  test('l’endpoint de disponibilité exige une date valide', async () => {
    const list = await dir.get(`/pediatricians?${qs({ pageSize: 1 })}`);
    const id = items(list.body)[0].id;
    const bad = await dir.get(`/pediatricians/${id}/availability?date=2026-13-45`);
    assert.equal(bad.status, 400);

    const ok = await dir.get(`/pediatricians/${id}/availability?date=2030-01-01`);
    assert.equal(ok.status, 200);
    assert.ok(Array.isArray(ok.body.data.slots ?? ok.body.data));
  });
});
