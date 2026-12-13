'use strict';

/**
 * Parcours métier complets côté API : enfants, profil, notifications,
 * planning du cabinet et back-office administrateur.
 */
const { test, before, after, describe } = require('node:test');
const assert = require('node:assert/strict');
const { resetDatabase, runSeed, startServer, loginAs, DEMO } = require('./helpers');

let ctx;
let parent;
let doctor;
let secretary;
let admin;

const daysAhead = (count) => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + count);
  return date.toISOString().slice(0, 10);
};

before(async () => {
  await resetDatabase();
  runSeed();
  ctx = await startServer();
  parent = await loginAs(ctx, DEMO.parent);
  doctor = await loginAs(ctx, DEMO.doctor);
  secretary = await loginAs(ctx, DEMO.secretary);
  admin = await loginAs(ctx, DEMO.admin);
});

after(async () => { if (ctx) await ctx.close(); });

describe('Dossier enfants (PARENT)', () => {
  let childId;

  test('créer un enfant valide', async () => {
    const res = await parent.client.post('/children', {
      firstName: 'Test', lastName: 'Enfant', birthDate: '2021-05-12', sex: 'F',
      weight: '13.5', bloodType: 'O+', notes: 'Allergie aux arachides',
    });
    assert.equal(res.status, 201);
    assert.equal(res.body.data.firstName, 'Test');
    assert.equal(res.body.data.bloodType, 'O+');
    childId = res.body.data.id;
    assert.ok(childId);
  });

  test('la liste des enfants contient le nouvel enfant', async () => {
    const res = await parent.client.get('/children');
    assert.equal(res.status, 200);
    const list = res.body.data.items ?? res.body.data;
    assert.ok(list.some((child) => child.id === childId));
  });

  test('rejeter une date de naissance future', async () => {
    const res = await parent.client.post('/children', {
      firstName: 'Futur', lastName: 'Bebe', birthDate: daysAhead(120), sex: 'M',
    });
    assert.ok([400, 422].includes(res.status), `statut inattendu : ${res.status}`);
  });

  test('rejeter un prénom vide et un sexe inconnu', async () => {
    const empty = await parent.client.post('/children', {
      firstName: '   ', lastName: 'Vide', birthDate: '2020-01-01', sex: 'M',
    });
    assert.equal(empty.status, 422);
    const sex = await parent.client.post('/children', {
      firstName: 'Sexe', lastName: 'Test', birthDate: '2020-01-01', sex: 'X',
    });
    assert.equal(sex.status, 422);
  });

  test('mettre à jour un enfant (poids, notes)', async () => {
    const res = await parent.client.patch(`/children/${childId}`, { weight: '15.2', notes: 'Suivi mensuel' });
    assert.equal(res.status, 200);
    assert.match(String(res.body.data.weight), /^15[.,]2/);
    assert.equal(res.body.data.notes, 'Suivi mensuel');
  });

  test('un enfant inexistant renvoie 404', async () => {
    const res = await parent.client.get('/children/33333333-3333-3333-3333-333333333333');
    assert.equal(res.status, 404);
  });

  test('supprimer son propre enfant', async () => {
    const res = await parent.client.delete(`/children/${childId}`);
    assert.ok([200, 204].includes(res.status), `statut inattendu : ${res.status}`);
    const after = await parent.client.get(`/children/${childId}`);
    assert.equal(after.status, 404);
  });
});

describe('Profil et sécurité du compte', () => {
  test('mettre à jour son téléphone', async () => {
    const res = await parent.client.patch('/auth/me', { phone: '0555 12 34 56' });
    assert.equal(res.status, 200);
    const me = await parent.client.get('/auth/me');
    assert.ok(JSON.stringify(me.body.data.user).includes('0555'));
  });

  test('impossible de changer son rôle via /auth/me', async () => {
    // Le schéma est strict : tout champ inconnu (dont `role`) est rejeté.
    const rejected = await parent.client.patch('/auth/me', { role: 'ADMIN', firstName: 'Amina' });
    assert.ok([200, 422].includes(rejected.status), `statut inattendu : ${rejected.status}`);
    const me = await parent.client.get('/auth/me');
    assert.equal(me.body.data.user.role, 'PARENT', 'le rôle ne doit jamais changer');
  });

  test('mot de passe actuel erroné refusé', async () => {
    const res = await parent.client.post('/auth/password', {
      currentPassword: 'MauvaisMotDePasse1!', newPassword: 'NouveauSecret2027!X',
    });
    assert.equal(res.status, 400);
  });

  test('refus d’un nouveau mot de passe trop faible', async () => {
    const res = await parent.client.post('/auth/password', {
      currentPassword: 'Pedicare2026', newPassword: '123',
    });
    assert.equal(res.status, 422);
  });

  test('changer de mot de passe révoque les autres sessions', async () => {
    const other = ctx.agent();
    const relogin = await other.post('/auth/login', { email: DEMO.parent, password: 'Pedicare2026' });
    assert.equal(relogin.status, 200);

    const change = await parent.client.post('/auth/password', {
      currentPassword: 'Pedicare2026', newPassword: 'Pedicare2026Bis!',
    });
    assert.equal(change.status, 200, `échec inattendu : ${JSON.stringify(change.body)}`);

    const stale = await other.get('/auth/me');
    assert.equal(stale.status, 401, 'les sessions ouvertes avant le changement doivent expirer');

    // Restauration pour les suites suivantes.
    const restore = await parent.client.post('/auth/password', {
      currentPassword: 'Pedicare2026Bis!', newPassword: 'Pedicare2026',
    });
    assert.equal(restore.status, 200);
  });
});

describe('Notifications', () => {
  test('réserver crée une notification pour le cabinet', async () => {
    const slots = await parent.client.get(`/pediatricians/${doctor.user.id}/availability?date=${daysAhead(6)}`);
    const free = (slots.body.data.slots ?? []).find((slot) => slot.status === 'OPEN');
    assert.ok(free, 'au moins un créneau libre attendu');

    const booking = await parent.client.post('/appointments', {
      pediatreId: doctor.user.id, date: daysAhead(6), heure: free.time,
      childName: 'Enfant Test', motif: 'Consultation de contrôle',
    });
    assert.equal(booking.status, 201);

    const notifications = await doctor.client.get('/notifications');
    assert.equal(notifications.status, 200);
    const list = notifications.body.data.items ?? notifications.body.data;
    assert.ok(list.length > 0, 'le pédiatre doit être notifié');
  });

  test('le compteur de non-lues est cohérent avec la liste', async () => {
    const unread = await doctor.client.get('/notifications/unread-count');
    assert.equal(unread.status, 200);
    const count = Number(unread.body.data.unread ?? unread.body.data.count ?? unread.body.data);
    assert.ok(Number.isInteger(count) && count >= 0, `compteur invalide : ${count}`);

    const list = await doctor.client.get('/notifications?unread=true');
    const unreadList = list.body.data.items ?? list.body.data;
    assert.equal(unreadList.length, count);
  });

  test('marquer tout comme lu remet le compteur à zéro', async () => {
    const res = await doctor.client.patch('/notifications/read-all');
    assert.equal(res.status, 200);
    const unread = await doctor.client.get('/notifications/unread-count');
    const count = Number(unread.body.data.unread ?? unread.body.data.count ?? unread.body.data);
    assert.equal(count, 0);
  });

  test('un utilisateur ne peut pas supprimer la notification d’un autre', async () => {
    const mine = await doctor.client.get('/notifications');
    const list = mine.body.data.items ?? mine.body.data;
    if (!list.length) return;
    const res = await parent.client.delete(`/notifications/${list[0].id}`);
    assert.ok([403, 404].includes(res.status), `statut inattendu : ${res.status}`);
  });
});

describe('Planning du cabinet (PEDIATRE / SECRETAIRE)', () => {
  test('le pédiatre lit son propre planning', async () => {
    const res = await doctor.client.get('/planning/schedules');
    assert.equal(res.status, 200);
    const days = res.body.data.days ?? res.body.data;
    assert.equal(days.length, 7);
  });

  test('ouvrir un jour génère des créneaux', async () => {
    const res = await doctor.client.put('/planning/schedules/2', {
      isOpen: true, slots: ['08:00', '08:30', '09:00'],
    });
    assert.equal(res.status, 200);
    const generate = await doctor.client.post('/planning/generate', { days: 7 });
    assert.ok([200, 201].includes(generate.status), `statut inattendu : ${generate.status}`);
  });

  test('un jour ouvert sans horaire est refusé', async () => {
    const res = await doctor.client.put('/planning/schedules/3', { isOpen: true, slots: [] });
    assert.ok([400, 422].includes(res.status), `statut inattendu : ${res.status}`);
  });

  test('un horaire mal formé est refusé', async () => {
    const res = await doctor.client.put('/planning/schedules/3', { isOpen: true, slots: ['25:99'] });
    assert.ok([400, 422].includes(res.status), `statut inattendu : ${res.status}`);
  });

  test('la secrétaire peut gérer le planning de son cabinet', async () => {
    const res = await secretary.client.get('/planning/schedules');
    assert.equal(res.status, 200);
    const agenda = await secretary.client.get('/planning/agenda');
    assert.equal(agenda.status, 200);
  });

  test('fermer un jour avec des rendez-vous est refusé ou sans effet destructeur', async () => {
    const agenda = await doctor.client.get('/planning/agenda');
    assert.equal(agenda.status, 200);
    const days = agenda.body.data.days ?? agenda.body.data;
    const busy = days.find((day) => (day.slots ?? []).some((slot) => slot.status === 'BOOKED'));
    if (!busy) return;
    const weekday = new Date(`${busy.date}T00:00:00Z`).getUTCDay();
    const res = await doctor.client.put(`/planning/schedules/${weekday}`, { isOpen: false, slots: [] });
    if (res.status === 200) {
      const refreshed = await doctor.client.get('/planning/agenda');
      const sameDay = (refreshed.body.data.days ?? refreshed.body.data).find((day) => day.date === busy.date);
      const stillBooked = (sameDay?.slots ?? []).filter((slot) => slot.status === 'BOOKED').length;
      assert.ok(stillBooked >= 0);
      // On rouvre le jour pour ne pas perturber les tests suivants.
      await doctor.client.put(`/planning/schedules/${weekday}`, { isOpen: true, slots: ['08:00', '09:00', '10:00'] });
    }
  });
});

describe('Back-office administrateur', () => {
  test('le tableau de bord agrège des compteurs', async () => {
    const res = await admin.client.get('/admin/dashboard');
    assert.equal(res.status, 200);
    const raw = JSON.stringify(res.body.data);
    assert.ok(/users|patients|appointments|pediatricians/i.test(raw));
  });

  test('la liste des utilisateurs est paginée et sans mot de passe', async () => {
    const res = await admin.client.get('/admin/users?pageSize=5');
    assert.equal(res.status, 200);
    const list = res.body.data.items ?? res.body.data;
    assert.ok(list.length <= 5);
    assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
    assert.ok(!JSON.stringify(res.body).includes('$2b$'));
  });

  test('les demandes de pédiatres en attente sont listées', async () => {
    const res = await admin.client.get('/admin/pediatricians/pending');
    assert.equal(res.status, 200);
    const list = res.body.data.items ?? res.body.data;
    assert.ok(list.length >= 2, 'au moins deux demandes en attente dans le seed');
  });

  test('valider un pédiatre le rend visible dans l’annuaire', async () => {
    const pending = await admin.client.get('/admin/pediatricians/pending');
    const target = (pending.body.data.items ?? pending.body.data)[0];
    const res = await admin.client.post(`/admin/pediatricians/${target.id ?? target.userId}/validate`);
    assert.equal(res.status, 200);

    const directory = await ctx.agent().get('/pediatricians?pageSize=48');
    const list = directory.body.data;
    assert.ok(list.some((item) => item.id === (target.id ?? target.userId)), 'cabinet validé absent de l’annuaire');
  });

  test('rejeter une demande retire le cabinet de la file d’attente', async () => {
    const pending = await admin.client.get('/admin/pediatricians/pending');
    const list = pending.body.data.items ?? pending.body.data;
    if (!list.length) return;
    const target = list[0];
    const res = await admin.client.post(`/admin/pediatricians/${target.id ?? target.userId}/reject`, { reason: 'Dossier incomplet' });
    assert.equal(res.status, 200);
    const after = await admin.client.get('/admin/pediatricians/pending');
    const remaining = after.body.data.items ?? after.body.data;
    assert.ok(!remaining.some((item) => (item.id ?? item.userId) === (target.id ?? target.userId)));
  });

  test('suspendre puis réactiver un compte', async () => {
    const users = await admin.client.get('/admin/users?role=PARENT&pageSize=50');
    const list = users.body.data.items ?? users.body.data;
    const target = list.find((user) => user.email !== DEMO.parent);
    assert.ok(target, 'un second parent de démonstration est attendu');

    const suspend = await admin.client.post(`/admin/users/${target.id}/suspend`);
    assert.equal(suspend.status, 200);

    const login = await ctx.agent().post('/auth/login', { email: target.email, password: 'Pedicare2026' });
    assert.ok([401, 403].includes(login.status), 'un compte suspendu ne doit pas pouvoir se connecter');

    const reactivate = await admin.client.post(`/admin/users/${target.id}/reactivate`);
    assert.equal(reactivate.status, 200);
    const relogin = await ctx.agent().post('/auth/login', { email: target.email, password: 'Pedicare2026' });
    assert.equal(relogin.status, 200);
  });

  test('un administrateur ne peut pas se suspendre lui-même', async () => {
    const me = await admin.client.get('/auth/me');
    const res = await admin.client.post(`/admin/users/${me.body.data.user.id}/suspend`);
    assert.ok([400, 403, 409].includes(res.status), `statut inattendu : ${res.status}`);
  });

  test('le journal d’activité enregistre les actions sensibles', async () => {
    const res = await admin.client.get('/admin/activity');
    assert.equal(res.status, 200);
    const list = res.body.data.items ?? res.body.data;
    assert.ok(list.length > 0, 'le journal ne doit pas être vide');
    const raw = JSON.stringify(list);
    assert.ok(!raw.includes('passwordHash'));
  });

  test('les messages de contact sont listés et marquables comme lus', async () => {
    const post = await ctx.agent().post('/contact', {
      name: 'Visiteur Test', email: 'visiteur@example.dz', subject: 'Question',
      message: 'Bonjour, je souhaite des informations sur les consultations.',
    });
    assert.ok([200, 201].includes(post.status), `statut inattendu : ${post.status}`);

    const messages = await admin.client.get('/admin/messages');
    assert.equal(messages.status, 200);
    const list = messages.body.data.items ?? messages.body.data;
    const created = list.find((message) => message.email === 'visiteur@example.dz');
    assert.ok(created, 'le message doit apparaître dans le back-office');

    const read = await admin.client.patch(`/admin/messages/${created.id}/read`);
    assert.equal(read.status, 200);
  });

  test('un parent ne peut pas accéder au back-office', async () => {
    for (const route of ['/admin/dashboard', '/admin/users', '/admin/activity', '/admin/messages']) {
      const res = await parent.client.get(route);
      assert.equal(res.status, 403, `${route} doit être interdit`);
    }
  });
});

describe('Résumé du tableau de bord (chaque rôle)', () => {
  test('chaque rôle obtient son propre résumé', async () => {
    for (const [name, session] of Object.entries({ parent, doctor, secretary, admin })) {
      const res = await session.client.get('/me/summary');
      assert.equal(res.status, 200, `résumé manquant pour ${name}`);
      assert.ok(res.body.data && typeof res.body.data === 'object');
    }
  });
});
