'use strict';

/**
 * Authentification : connexion, session, inscription, mots de passe, RBAC.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, runSeed, startServer, loginAs, DEMO } = require('./helpers');

let ctx;

before(async () => {
  await resetDatabase();
  runSeed();
  ctx = await startServer();
});

after(async () => { if (ctx) await ctx.close(); });

describe('Santé et socle', () => {
  test('GET /health répond 200 et signale la base en ligne', async () => {
    const res = await ctx.agent().get('/health');
    assert.equal(res.status, 200);
    assert.equal(res.body.status, 'ok');
    assert.equal(res.body.database, 'up');
  });

  test('une route inconnue renvoie 404 avec une enveloppe normalisée', async () => {
    const res = await ctx.agent().get('/inconnue');
    assert.equal(res.status, 404);
    assert.equal(res.body.error.code, 'NOT_FOUND');
    assert.ok(res.body.requestId);
  });

  test('les en-têtes de sécurité sont présents (helmet)', async () => {
    const res = await ctx.agent().get('/health');
    assert.ok(res.headers.get('x-content-type-options'));
    assert.equal(res.headers.get('x-powered-by'), null);
  });
});

describe('Connexion', () => {
  test('identifiants valides : 200, cookie HTTP-only et utilisateur sans hash', async () => {
    const client = ctx.agent();
    const res = await client.post('/auth/login', { email: DEMO.parent, password: DEMO.password });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.email, DEMO.parent);
    assert.equal(res.body.data.user.role, 'PARENT');
    assert.equal(res.body.data.user.passwordHash, undefined);
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith('pedicare.sid='));
    assert.ok(cookie, 'cookie de session attendu');
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Lax/i);
  });

  test('mot de passe incorrect : 401 INVALID_CREDENTIALS sans révéler le compte', async () => {
    const res = await ctx.agent().post('/auth/login', { email: DEMO.parent, password: 'Mauvais123' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'INVALID_CREDENTIALS');
    assert.equal(res.body.error.message, 'E-mail ou mot de passe incorrect.');
  });

  test('compte inexistant : même message et même code (pas d’énumération)', async () => {
    const res = await ctx.agent().post('/auth/login', { email: 'fantome@pedicare.dz', password: 'Mauvais123' });
    assert.equal(res.status, 401);
    assert.equal(res.body.error.message, 'E-mail ou mot de passe incorrect.');
  });

  test('pédiatre en attente : connexion refusée avec explication', async () => {
    const res = await ctx.agent().post('/auth/login', { email: DEMO.pendingDoctor, password: DEMO.password });
    assert.equal(res.status, 403);
    assert.match(res.body.error.message, /attente de validation/i);
  });

  test('validation stricte : e-mail invalide → 422 détaillé', async () => {
    const res = await ctx.agent().post('/auth/login', { email: 'pas-un-email', password: 'x' });
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
    assert.ok(res.body.error.details.some((d) => d.field === 'email'));
  });

  test('champ inconnu refusé (tentative d’injection de rôle)', async () => {
    const res = await ctx.agent().post('/auth/login', {
      email: DEMO.parent, password: DEMO.password, role: 'ADMIN',
    });
    assert.equal(res.status, 422);
  });
});

describe('Session', () => {
  test('/auth/me renvoie l’utilisateur authentifié', async () => {
    const { client, user } = await loginAs(ctx, DEMO.parent);
    const res = await client.get('/auth/me');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.id, user.id);
  });

  test('sans session : 401', async () => {
    const res = await ctx.agent().get('/auth/me');
    assert.equal(res.status, 401);
    assert.equal(res.body.error.code, 'UNAUTHENTICATED');
  });

  test('la déconnexion invalide la session côté serveur', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    assert.equal((await client.get('/auth/me')).status, 200);
    const out = await client.post('/auth/logout');
    assert.equal(out.status, 204);
    assert.equal((await client.get('/auth/me')).status, 401);
  });

  test('l’identité ne peut pas être forcée par un en-tête client', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    const res = await client.get('/auth/me', { 'X-User-Id': '00000000-0000-0000-0000-000000000000', 'X-Role': 'ADMIN' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.role, 'PARENT');
  });
});

describe('Inscription', () => {
  test('un parent est créé, connecté immédiatement et reçoit une notification', async () => {
    const client = ctx.agent();
    const email = `nouveau.parent.${Date.now()}@example.dz`;
    const res = await client.post('/auth/register', {
      role: 'parent',
      firstName: 'Nadia',
      lastName: 'Kaci',
      email,
      password: 'MotDePasse1',
      phone: '0550112233',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.role, 'PARENT');
    assert.equal(res.body.data.requiresValidation, false);

    const me = await client.get('/auth/me');
    assert.equal(me.status, 200);
    const notifs = await client.get('/notifications');
    assert.ok(notifs.body.data.some((n) => /Bienvenue/i.test(n.title)));
  });

  test('un pédiatre est créé en attente, jamais visible dans l’annuaire', async () => {
    const email = `dr.nouveau.${Date.now()}@example.dz`;
    const res = await ctx.agent().post('/auth/register', {
      role: 'pediatre',
      firstName: 'Sofiane',
      lastName: 'Cherif',
      email,
      password: 'MotDePasse1',
      phone: '0661223344',
      specialty: 'Pédiatrie générale',
      clinic: 'Cabinet Test',
      district: 'Centre-ville',
      experience: 5,
      fee: 1600,
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.user.status, 'PENDING');
    assert.equal(res.body.data.requiresValidation, true);

    const login = await ctx.agent().post('/auth/login', { email, password: 'MotDePasse1' });
    assert.equal(login.status, 403, 'un compte en attente ne peut pas se connecter');

    const directory = await ctx.agent().get('/pediatricians?search=Cherif');
    assert.equal(directory.body.pagination.total, 0);
  });

  test('impossible de créer un administrateur via l’API publique', async () => {
    const res = await ctx.agent().post('/auth/register', {
      role: 'admin',
      firstName: 'Pirate',
      lastName: 'Admin',
      email: 'pirate@example.dz',
      password: 'MotDePasse1',
    });
    assert.equal(res.status, 422);
  });

  test('e-mail déjà utilisé : 409 conflit explicite (insensible à la casse)', async () => {
    const res = await ctx.agent().post('/auth/register', {
      role: 'parent',
      firstName: 'Amina',
      lastName: 'Bis',
      email: DEMO.parent.toUpperCase(),
      password: 'MotDePasse1',
    });
    assert.equal(res.status, 409);
    assert.equal(res.body.error.details.reason, 'EMAIL_TAKEN');
  });

  test('mot de passe trop faible refusé', async () => {
    const res = await ctx.agent().post('/auth/register', {
      role: 'parent', firstName: 'A', lastName: 'B', email: `faible.${Date.now()}@example.dz`, password: 'court',
    });
    assert.equal(res.status, 422);
  });
});

describe('Mot de passe et profil', () => {
  test('changement de mot de passe : ancien refusé, nouveau accepté', async () => {
    const email = `pwd.${Date.now()}@example.dz`;
    const client = ctx.agent();
    await client.post('/auth/register', {
      role: 'parent', firstName: 'Test', lastName: 'Pwd', email, password: 'AncienPass1',
    });

    const wrong = await client.post('/auth/password', { currentPassword: 'FauxPass1', newPassword: 'NouveauPass1' });
    assert.equal(wrong.status, 400);

    const ok = await client.post('/auth/password', { currentPassword: 'AncienPass1', newPassword: 'NouveauPass1' });
    assert.equal(ok.status, 200);

    const stale = await ctx.agent().post('/auth/login', { email, password: 'AncienPass1' });
    assert.equal(stale.status, 401);
    const fresh = await ctx.agent().post('/auth/login', { email, password: 'NouveauPass1' });
    assert.equal(fresh.status, 200);
  });

  test('mise à jour du profil : le rôle ne peut pas être modifié', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    const res = await client.patch('/auth/me', { phone: '0551999888' });
    assert.equal(res.status, 200);
    assert.equal(res.body.data.user.phone, '0551999888');
    assert.equal(res.body.data.user.role, 'PARENT');

    const attempt = await client.patch('/auth/me', { role: 'ADMIN' });
    assert.equal(attempt.status, 422);
  });

  test('vérification de contact : le code est généré mais annoncé comme non envoyé', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    const res = await client.post('/auth/contact-verification', { channel: 'EMAIL' });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.delivery, 'manual');
    assert.match(res.body.data.message, /Aucun e-mail/i);
  });
});

describe('Protection CSRF et limites', () => {
  test('une origine étrangère est refusée sur une requête mutante', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    const res = await client.post('/children', {
      firstName: 'X', lastName: 'Y', birthDate: '2020-01-01', sex: 'M',
    }, { Origin: 'https://attaquant.example' });
    assert.equal(res.status, 403);
  });

  test('l’origine configurée est acceptée', async () => {
    const { client } = await loginAs(ctx, DEMO.parent);
    const res = await client.post('/children', {
      firstName: 'Origin', lastName: 'Ok', birthDate: '2021-02-03', sex: 'F',
    }, { Origin: 'http://localhost:8000' });
    assert.equal(res.status, 201);
  });
});
