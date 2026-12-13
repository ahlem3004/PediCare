# PediCare — Plateforme de gestion des rendez-vous pédiatriques à Tiaret

Application **full-stack** de démonstration académique : prise de rendez-vous entre parents, pédiatres
et secrétariats médicaux de la wilaya de Tiaret (Algérie).

> ⚠️ **PediCare est un projet universitaire de démonstration, non certifié comme dispositif médical.**
> Les pédiatres, adresses, avis et statistiques sont **entièrement fictifs**. Aucun message électronique
> ni SMS réel n'est envoyé (aucun fournisseur n'étant configuré, les notifications sont internes à
> l'application). L'application ne doit pas être utilisée pour des soins réels.

---

## 1. Architecture

| Couche | Technologies | Rôle |
|---|---|---|
| Interface | HTML5, CSS3, JavaScript ES6+ (aucun framework) | 10 pages, design et responsive conservés |
| API | Node.js, Express 5, Zod | REST `/api/v1`, validation stricte des entrées |
| Persistance | **PostgreSQL 16** + Prisma 7 | Source de vérité unique : utilisateurs, enfants, créneaux, rendez-vous, avis, notifications |
| Authentification | Sessions serveur `express-session` + `connect-pg-simple`, cookies **HTTP-only** | `SameSite=Lax`, `Secure` en production |
| Mots de passe | bcryptjs (12 tours ; 4 en test) | Jamais stockés ni journalisés en clair |
| Tests | `node:test` + PostgreSQL réel | 162 tests d'intégration HTTP et SQL |

**Aucune donnée métier n'est stockée dans le navigateur.** Le `localStorage` ne conserve qu'un indice
d'interface (identifiant de session affiché) ; l'autorisation est vérifiée **à chaque requête** côté serveur.
Toutes les décisions d'autorisation (rôle, périmètre cabinet, propriété d'une ressource) sont prises par l'API,
jamais par le frontend.

### Structure

```
PediCare/
├── *.html                  # 10 pages (index, doctors, doctor, login, register, book, 4 dashboards)
├── css/                    # styles (design system conservé)
├── js/                     # interface + client API
│   ├── api.js              # client fetch /api/v1
│   ├── api-hydration.js    # synchronisation base → cache d'affichage
│   ├── api-commands.js     # actions réelles (réservation, annulation, planning…)
│   └── api-boot.js         # orchestration au chargement
└── backend/
    ├── prisma/
    │   ├── schema.prisma           # 14 modèles
    │   ├── migrations/0001_init/   # schéma SQL de référence (contraintes, index, déclencheurs)
    │   └── seed.js                 # jeu de démonstration idempotent
    ├── src/
    │   ├── app.js                  # Express, sessions, sécurité
    │   ├── routes/                 # 59 routes, garde-fous d'identifiants
    │   ├── controllers/            # validation → service → réponse
    │   ├── services/               # règles métier + autorisation de périmètre
    │   ├── repositories/           # accès aux données (Prisma)
    │   └── lib/                    # erreurs, sessions, mots de passe, temps
    ├── tests/                      # 7 suites d'intégration
    └── scripts/reset-db.js         # réinitialisation contrôlée
```

---

## 2. Installation

### Prérequis

- Node.js ≥ 20 (testé sur Node 22)
- PostgreSQL ≥ 14 (testé sur PostgreSQL 16)

### Étapes

```bash
git clone <dépôt> PediCare
cd PediCare/backend

cp .env.example .env          # puis renseigner DATABASE_URL et SESSION_SECRET
npm install

# Créer la base
createdb pedicare             # ou : psql -c "CREATE DATABASE pedicare;"

npm run db:migrate            # applique la migration de référence
npm run db:seed               # insère le jeu de démonstration
# Variante sans binaires Prisma (réseau restreint) :
#   npm run db:push           # applique le SQL de référence via pg
npm start                     # http://localhost:4000
```

L'application et l'API sont servies par le **même serveur Express** : ouvrir <http://localhost:4000>.
Les requêtes du frontend sont relatives (`/api/v1/…`), il n'y a donc ni CORS ouvert ni URL codée en dur.

### Variables d'environnement (`backend/.env`)

| Variable | Rôle | Exemple |
|---|---|---|
| `DATABASE_URL` | Connexion PostgreSQL | `postgresql://postgres@127.0.0.1:5432/pedicare?schema=public` |
| `SESSION_SECRET` | Signature des cookies de session (≥ 32 caractères) | chaîne aléatoire |
| `PORT` | Port d'écoute | `4000` |
| `NODE_ENV` | `development` / `production` / `test` | `development` |
| `SEED_DEMO_PASSWORD` | Mot de passe des comptes de démonstration | `Pedicare2026` |
| `TEST_DATABASE_URL` | Base dédiée aux tests (nom contenant « test ») | `…/pedicare_test` |

**Production** : définir `SESSION_SECRET` robuste, `NODE_ENV=production` (cookies `Secure`, HSTS),
et **ne jamais exécuter le seed** (il refuse de s'exécuter si `NODE_ENV=production`).

---

## 3. Comptes de démonstration

Mot de passe commun : **`Pedicare2026`** (`SEED_DEMO_PASSWORD`).

| Rôle | Adresse e-mail | Accès |
|---|---|---|
| **Administrateur** | `admin@pedicare.dz` | Validation des pédiatres, gestion des comptes, messages, journal d'activité |
| **Parent** | `parent@pedicare.dz` | Enfants (Yacine, Lina), rendez-vous, PDF, évaluations |
| **Pédiatre** | `amine.benali@pedicare.dz` | Planning, créneaux, agenda du jour, patients, avis |
| **Secrétaire** | `secretaire@pedicare.dz` | Agenda du cabinet, patients du jour, confirmation par code |
| Pédiatre en attente | `mourad.talbi@pedicare.dz` | Connexion effective mais espace bloqué jusqu'à validation |
| Second parent | `samira.belaid@pedicare.dz` | Isolation des données à démontrer |
| Second cabinet | `sara.khelifi@pedicare.dz` | Isolation inter-cabinets |

**Comptes administrateurs** : créés **uniquement** par le seed serveur. L'inscription publique n'accepte
que `parent`, `pediatre` et `secretaire` (vérifié par test).

**Réinitialiser la démonstration** :

```bash
cd backend && npm run db:reset          # schéma reconstruit + seed
cd backend && npm run db:reset -- --empty   # schéma seul, sans données
```

Une opération destructrice n'est **volontairement pas exposée** dans l'interface web.

---

## 4. Fonctionnalités

### Visiteur
- Annuaire des pédiatres : recherche, filtres (spécialité, quartier), tris, pagination.
- Fiche cabinet : présentation, horaires hebdomadaires, avis, disponibilités.
- Réservation en 4 étapes ; formulaire de contact (persisté en base, visible par l'administrateur).

### Parent
- Enfants : création, modification, suppression (propriété vérifiée côté serveur).
- Rendez-vous : demande, annulation, reprogrammation, téléchargement du PDF, code de vérification.
- Évaluation possible **uniquement** après une consultation terminée.
- Profil, mot de passe, notifications internes.

### Pédiatre
- Planning hebdomadaire (jours d'ouverture + horaires), génération de créneaux sur 21 jours.
- Agenda du jour : confirmer, terminer, annuler ; vérification d'un code de réservation.
- Patients suivis, évaluations reçues, profil public.

### Secrétaire
- Agenda du **propre cabinet** (périmètre dérivé de la session, jamais d'un paramètre).
- Réservation pour le compte du cabinet, confirmation, annulation.
- Modification du planning du cabinet.

### Administrateur
- Tableau de bord agrégé (comptes, rendez-vous, chiffre d'affaires fictif, évaluations, créneaux).
- Validation / rejet des demandes de pédiatres → visibilité immédiate dans l'annuaire.
- Suspension / réactivation de comptes (déconnexion effective à la requête suivante).
- Messages de contact et journal d'activité.

---

## 5. Sécurité

| Mesure | Mise en œuvre |
|---|---|
| Identité | Cookie de session HTTP-only ; `req.user` rechargé depuis la base à chaque requête |
| Rôle | Toujours dérivé de la base ; jamais d'un en-tête, d'un corps ou d'un champ frontend |
| Périmètre | Pédiatre/secrétaire limités à leur cabinet ; parent limité à ses enfants et rendez-vous |
| Mots de passe | bcrypt (12 tours), politique 8+ caractères lettre + chiffre |
| Changement de mot de passe | Empreinte du hachage en session → **les autres sessions deviennent invalides** |
| Anti-fixation | Régénération de l'identifiant de session à la connexion |
| Force brute | Limitation de débit sur connexion, inscription, réservation, écritures |
| Validation | Schémas Zod stricts (`.strict()`) : tout champ inconnu est rejeté |
| Identifiants d'URL | Garde-fou UUID sur 25 routes (une URL malformée renvoie 400, jamais 500) |
| Fuites | Aucun `passwordHash` dans les réponses (vérifié par test) ; journal d'activité expurgé |
| En-têtes | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS en production |
| Données | Contraintes SQL : unicité partielle anti double réservation, déclencheurs de cohérence |

### Garanties vérifiées en base

- `appointments_active_slot_key` : index unique **partiel** — un créneau annulé redevient réservable.
- `appointments_active_doctor_slot_key` : pas deux rendez-vous actifs pour un même cabinet à la même heure.
- `pedicare_slot_status_sync` : le statut du créneau suit le rendez-vous, y compris lors d'une reprogrammation.
- Déclencheurs de cohérence : un rendez-vous doit correspondre à son créneau ; un profil doit correspondre au rôle.

---

## 6. Tests

```bash
cd backend
export TEST_DATABASE_URL="postgresql://postgres@127.0.0.1:5432/pedicare_test?schema=public"
npm test           # 162 tests
```

La base de test est **reconstruite** au démarrage de chaque suite (schéma + seed), puis détruite par les
scénarios. Aucun test ne touche la base de développement.

| Suite | Tests | Contenu |
|---|---|---|
| `auth.test.js` | 23 | Inscription, connexion, sessions, mots de passe, anti-escalade admin |
| `authorization.test.js` | 31 | Matrice anonyme (401), isolation parent, inter-cabinets, périmètre admin |
| `appointments.test.js` | 25 | Disponibilités, réservation, transitions, annulation, reprogrammation, concurrence |
| `database.test.js` | 19 | Contraintes, index partiels, déclencheurs, cascades |
| `seed.test.js` | 13 | Contenu du jeu fictif, idempotence, refus en production |
| `directory.test.js` | 18 | Annuaire, filtres, tris, pagination, absence de fuite |
| `workflows.test.js` | 33 | Enfants, profil, notifications, planning, back-office, résumés |

Points vérifiés notables :

- **Concurrence** : 10 réservations simultanées sur le même créneau → exactement 1 succès, 9 refus.
- **Isolation** : un parent ne peut ni lire ni modifier l'enfant ou le rendez-vous d'un autre (404/403).
- **Périmètre cabinet** : une secrétaire rattachée au cabinet A ne peut pas réserver pour le cabinet B.
- **Anti-escalade** : `POST /auth/register` avec `role: "admin"` est rejeté.

### Parcours vérifiés dans un navigateur (Chromium)

- Annuaire alimenté par la base (6 cabinets), filtres et tris fonctionnels.
- Connexion parent → réservation complète → code `PC-XXXXXX` → rendez-vous réellement `PENDING` en base,
  créneau passé `BOOKED`.
- Tableaux de bord parent, pédiatre, secrétaire et administrateur alimentés par l'API, sans erreur console.
- Confirmation d'un rendez-vous par la secrétaire → `CONFIRMED` avec `source = SECRETAIRE` en base.

---

## 7. Limites assumées

- **Données fictives** : aucun pédiatre réel, aucune donnée médicale réelle.
- **Non certifié** : ne constitue pas un dispositif médical ; aucune conformité réglementaire revendiquée.
- **Aucun envoi d'e-mail/SMS** : les notifications sont internes à l'application. Le code de vérification
  est généré côté serveur et affiché au personnel autorisé, jamais « envoyé ».
- **PDF généré côté navigateur** (jsPDF) à partir des données du serveur.
- **Paiement absent** : le tarif affiché est informatif.
- **Interface non migrée** vers un framework : choix explicite de conserver le design existant.

---

## 8. Licence et contexte

Projet universitaire de démonstration (2026) — Tiaret, Algérie.
Code fourni à des fins pédagogiques ; toute réutilisation en contexte de soins exige une certification,
un hébergement conforme et un audit de sécurité indépendant.
