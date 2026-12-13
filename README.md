# PediCare — Plateforme de gestion des rendez-vous pédiatriques à Tiaret

Projet universitaire de démonstration : application **front-end uniquement** (HTML5 / CSS3 / JavaScript ES6+),
sans backend ni base de données distante. Toutes les données sont conservées dans le `localStorage` du navigateur.

> **PediCare est une démonstration pédagogique.** Les pédiatres, les adresses, les avis et les statistiques
> sont **fictifs**. L'authentification est simulée côté navigateur et **ne constitue pas une sécurité réelle**.
> Aucune donnée n'est envoyée à un serveur.

---

## 1. Lancer le projet

Le projet est entièrement statique. Il fonctionne aussi en ouvrant directement `index.html`,
mais un **serveur HTTP local est recommandé** : le `localStorage` est alors partagé de façon fiable entre
toutes les pages, et `file://` est bloqué par certains navigateurs (Chrome, Edge).

### Méthode recommandée (Python 3, déjà installé sur Linux/macOS)

```bash
cd PediCare
python3 -m http.server 8000
```

Puis ouvrir **<http://localhost:8000>**.

### Alternatives

| Méthode | Commande / manipulation |
|---|---|
| Node.js | `npx serve -l 8000` (ou `npx http-server -p 8000`) |
| Extension VS Code | **Live Server** → clic droit sur `index.html` → *Open with Live Server* |
| PHP | `php -S localhost:8000` |

Aucune installation, aucun `npm install`, aucune compilation : les bibliothèques tierces sont déjà dans `assets/vendor/`.

---

## 2. Comptes de démonstration

Mot de passe identique pour tous les comptes : **`Demo1234`**
(la page de connexion propose un bouton d'accès rapide pour chaque profil).

| Rôle | Adresse e-mail | Accès |
|---|---|---|
| **Administrateur** | `admin@pedicare.dz` | `dashboard-admin.html` — validation des pédiatres, utilisateurs, messages, statistiques, réinitialisation |
| **Parent** | `parent@pedicare.dz` | `dashboard-parent.html` — 2 enfants (Yacine, Lina), rendez-vous, documents PDF, évaluations |
| **Pédiatre** | `amine.benali@pedicare.dz` | `dashboard-pediatre.html` — planning, créneaux, patients, évaluations |
| **Secrétaire** | `secretaire@pedicare.dz` | `dashboard-secretaire.html` — patients du jour, vérification de code, rappels, statistiques |
| Pédiatre en attente | `mourad.talbi@pedicare.dz` | Connexion refusée tant que l'administrateur n'a pas validé le profil (à démontrer) |
| Second secrétariat | `nawel.benziane@pedicare.dz` | Rattachée au Dr Sara Khelifi |

Autres données de démonstration : 6 pédiatres validés, 2 demandes en attente, 2 parents, 2 secrétaires,
des rendez-vous répartis sur les semaines à venir, et des créneaux générés automatiquement sur 21 jours.

**Réinitialiser la démonstration** : *Espace administrateur → Paramètres → Réinitialiser la démonstration*
(les données sont restaurées et vous êtes redirigé vers la connexion).

---

## 3. Pages du site

| Page | Contenu |
|---|---|
| `index.html` | Accueil : navigation, hero « La santé de votre enfant, notre priorité », annuaire des pédiatres (recherche + filtres quartier/spécialité), parcours en 3 étapes, arguments, statistiques de démonstration, témoignages (fictifs), contact, footer |
| `doctors.html` | Annuaire complet avec recherche, filtres, tri et pagination |
| `doctor.html?id=…` | Fiche praticien : présentation, coordonnées, horaires, disponibilités réelles, boutons de réservation et « Compte secrétaire » |
| `register.html` | Inscription **Parent / Pédiatre / Secrétaire** (pédiatre préselectionné depuis une fiche) |
| `login.html` | Connexion avec onglets par rôle, accès rapide de démonstration, redirection `?next=` |
| `book.html` | Parcours de réservation public (visiteur connecté ou non) |
| `dashboard-parent.html` | Espace parent (8 vues) |
| `dashboard-pediatre.html` | Espace pédiatre (7 vues) |
| `dashboard-secretaire.html` | Espace secrétaire (7 vues) |
| `dashboard-admin.html` | Espace administrateur (6 vues) |

---

## 4. Fonctionnalités implémentées

### Parcours visiteur / parent
- Recherche par nom, filtres par **quartier** et **spécialité**, pagination.
- Fiche pédiatre avec **créneaux réellement disponibles** (calculés depuis le planning du praticien).
- **Réservation en 3 étapes** (visiteur) ou **4 étapes** (parent connecté) :
  choix du pédiatre → enfant → date & heure → confirmation.
- Ajout d'un enfant **pendant** la réservation (modale) ; le nouvel enfant apparaît immédiatement.
- **Vérification de disponibilité au moment de la confirmation** : un créneau déjà réservé est refusé,
  il n'y a jamais de double réservation.
- Génération d'un **code de vérification unique** au format `PC-XXXX-XXXX`.
- Génération d'une **fiche PDF** avec jsPDF : logo, titre « Confirmation de rendez-vous pédiatrique »,
  noms de l'enfant, du parent et du pédiatre, code, date, heure, adresse, message et date de génération.
- Consultation, téléchargement, aperçu et **annulation** des rendez-vous.
- **Évaluations** (note + commentaire) des pédiatres consultés.
- Notifications internes (rendez-vous, rappels, validation de profil).
- Gestion du profil et des enfants (ajout, modification, suppression).

### Pédiatre
- **Gestion des créneaux** : horaires récurrents par jour de la semaine (ajout/suppression à la volée),
  ouverture/fermeture d'une journée, créneaux ponctuels, régénération sur 21 jours.
  Toute modification se répercute **immédiatement** dans la réservation des parents, sans toucher aux créneaux réservés.
- Planning mensuel cliquable, liste des rendez-vous (confirmer / terminer / annuler).
- Patients suivis avec fiches détaillées.
- Évaluations reçues et note moyenne.

### Secrétaire
- **Patients du jour** et planning du cabinet.
- **Vérification d'un code** (saisie caractère par caractère ou code complet, tolérante à la casse,
  aux espaces et au préfixe `PC-`) : affiche le rendez-vous, permet de le confirmer ou de le clôturer.
- **Rappels** aux parents (notification interne simulée).
- **Statistiques** du cabinet (volumes, statuts, revenus indicatifs, répartition mensuelle).

### Administrateur
- **Validation / refus** des demandes d'inscription de pédiatres (la validation publie le profil
  dans l'annuaire et génère automatiquement 21 jours de créneaux).
- Suspension et réactivation de profils, consultation des utilisateurs.
- Messagerie de contact, statistiques globales, réinitialisation de la démonstration.

### Transverse
- Design **clair uniquement**, palette médicale (#2563EB, #14B8A6, #FFFFFF, #EFF6FF, #F1F5F9), police Manrope/Inter en local.
- **Responsive** (mobile, tablette, ordinateur) avec menu latéral coulissant et en-tête adaptatif.
- États **vides** et **d'erreur** explicites, notifications *toast*, modales de confirmation.
- **Persistance** dans `localStorage` : un rafraîchissement ne perd aucune donnée.
- **Aucun bouton mort** : chaque lien, filtre, recherche et formulaire est fonctionnel.

---

## 5. Concepts UML traduits en JavaScript

| Concept UML | Implémentation |
|---|---|
| `User` (abstraite), `Parent`, `Pediatre`, `Secretaire`, `Administrateur` | `js/entities.js` — classes avec héritage, `PC.UserFactory` pour l'instanciation polymorphe |
| `Enfant`, `Creneau`, `RendezVous`, `Evaluation`, `StatutRendezVous` | `js/entities.js` |
| `Repository` / `IRepository` | `js/storage.js` — `all / find / findBy / filter / insert / update / save / remove / removeWhere` |
| `DatabaseConnection` (simulation) | `PC.db` : persistance `localStorage`, `seed()`, `reset()`, `snapshot()`, `stats()` |
| `AuthService` | `js/services.js` — session, `login`, `logout`, `updateProfile`, `changePassword` |
| `InscriptionService` | `PC.RegistrationService.register(role, data)` |
| `ContactVerifier` | `PC.contactVerifier` — validation e-mail / téléphone |
| `PediatreService` | `PC.pediatricians` — annuaire, validation, suspension, secrétaires |
| `PlanningService` | `PC.planning` — créneaux, disponibilités, synchronisation planning ↔ réservation |
| `RendezVousService` | `PC.appointments` — création, annulation, confirmation, recherche, statistiques |
| `EvaluationService` | `PC.EvaluationService` |
| `Observer` / `NotificationObserver` / `StatistiquesObserver` | `js/services.js` — abonnés au bus `PC.db.bus` |
| `NotificationChannel` / `EmailChannel` / `SmsChannel` | `js/services.js` — canaux simulés (aucun envoi réel) |

---

## 6. Structure du projet

```
PediCare/
├── index.html · doctors.html · doctor.html · book.html
├── login.html · register.html
├── dashboard-parent.html · dashboard-pediatre.html
├── dashboard-secretaire.html · dashboard-admin.html
├── css/
│   ├── style.css          # jetons de design, base, composants publics
│   ├── components.css     # cartes, fiches, parcours de réservation
│   ├── dashboard.css      # tableaux de bord, tableaux, calendrier
│   └── responsive.css     # points de rupture (1024 / 768 / 560 px)
├── js/
│   ├── core.js            # configuration, utilitaires, hachage de démonstration
│   ├── entities.js        # classes UML
│   ├── storage.js         # base locale simulée + repository + jeu de données
│   ├── services.js        # services métier, observateurs, notifications
│   ├── ui.js              # validation, modales, toasts, badges
│   ├── layout.js · main.js · doctors.js
│   ├── auth.js            # connexion / inscription
│   ├── booking.js         # parcours de réservation
│   ├── dashboard.js       # coquille commune des tableaux de bord
│   ├── parent.js · pediatrician.js · secretary.js · admin.js
│   └── pdf.js             # génération de la fiche PDF (jsPDF)
└── assets/
    ├── fonts/             # Manrope & Inter (woff2, locales)
    ├── img/               # illustration, photos, favicon
    └── vendor/            # jsPDF 2.5.2, Lucide (icônes) — versions locales
```

---

## 7. Tests effectués

Les tests sont automatisés avec **jsdom** (rendu des pages et manipulation du DOM sans navigateur) et complétés
par des vérifications dans **Chromium**.

| Suite | Périmètre | Résultat |
|---|---|---|
| Fonctionnelle (77 tests) | Entités, repository, authentification, inscription, planning, réservation, anti-double-réservation, PDF (octets générés), évaluations, statistiques, réinitialisation, rendu des 10 pages | **77 / 77** |
| Interactions (42 tests) | Événements de clic réels : filtres d'accueil, connexion, inscription, navigation des 4 tableaux de bord, annulation, ajout d'enfant, PDF, vérification de code, validation admin | **42 / 42** |
| Régressions (23 tests) | Formats de téléphone, synchronisation des créneaux après modification du planning, préservation des créneaux réservés, codes tolérants, double réservation, persistance, réinitialisation, tri de l'annuaire | **23 / 23** |

Vérifications complémentaires réalisées dans Chromium :

- **Rendu des 10 pages** et de **14 vues** de tableaux de bord sans erreur console.
- **Parcours de réservation visiteur** complet → code `PC-…` généré → PDF téléchargeable.
- **Parcours de réservation parent** complet (4 étapes), y compris l'ajout d'un enfant en cours de route.
- **Fiche PDF** rasterisée et relue : mise en page, accents, code, pseudo-QR et mentions de démonstration conformes.
- **Vérification de code** côté secrétariat : code complet, sans préfixe, en minuscules, code inconnu.
- **Validation d'un pédiatre** par l'administrateur : profil publié, 126 créneaux générés.
- **Réinitialisation** de la démonstration : session effacée, données restaurées, redirection vers la connexion.
- **Affichage mobile** (390 × 844) : aucun débordement horizontal.

Reproduire les suites (Node.js ≥ 18, jsdom installé) :

```bash
node functional.js      # 77 tests
node ui-flows.js        # 42 tests
node regressions.js     # 23 tests
```

**Total : 142 tests automatisés, tous au vert.** Les tests ne sont pas livrés dans le dépôt (dossier de travail séparé) ;
les pages se vérifient également à la main à l'aide du tableau des comptes ci-dessus.

### Parcours vérifiés manuellement dans Chromium

| Parcours | Vérification |
|---|---|
| Réservation visiteur | 3 étapes, formulaire patient validé, code `PC-…` généré, PDF téléchargé |
| Réservation parent | 4 étapes, ajout d'enfant en cours de route, créneau confirmé puis visible dans « Mes rendez-vous » |
| Double réservation | second essai sur le même créneau refusé |
| PDF | fichier `PediCare-RDV-<code>.pdf` ouvert et relu (logo, code, accents, mentions de démonstration) |
| Vérification de code (secrétariat) | code complet, sans préfixe, en minuscules, code inexistant |
| Gestion des créneaux | retrait/ajout d'une heure répercuté sur la réservation, jour fermé, créneau ponctuel |
| Validation administrateur | profil publié, créneaux générés, connexion ensuite autorisée |
| Évaluations | note + commentaire publiés, second avis sur le même rendez-vous refusé |
| Réinitialisation | données restaurées, session effacée, retour à la connexion |
| Responsive | 390 / 768 / 1024 / 1440 px sans débordement horizontal |

---

## 8. Limites connues (choix assumés de la démonstration)

1. **Aucun backend** : les données vivent dans le `localStorage` du navigateur. Elles sont propres à chaque
   navigateur et perdues si le stockage est vidé.
2. **Authentification simulée** : aucun mot de passe n'est stocké en clair (empreinte 64 bits maison, format
   `pc1$…`, avec sel applicatif), mais la vérification s'exécute côté client — **ce n'est pas un mécanisme de
   sécurité de production** : un hachage non cryptographique se force par force brute.
3. **Mots de passe de démonstration publics** (`Demo1234`) et affichés sur la page de connexion : c'est volontaire
   pour la soutenance.
4. **PDF** : généré localement par jsPDF (police standard, pas de police embarquée) et marqué
   « Document de démonstration — non valable comme pièce médicale ».
5. **Notifications et rappels** : simulés (journal interne et *toasts*), aucun e-mail ni SMS n'est envoyé.
6. **Paiement, téléconsultation, dossier médical complet** : hors périmètre du projet.
7. Les **photos des pédiatres** et l'illustration de la page d'accueil sont générées pour la démonstration ;
   les personnes représentées ne sont pas des médecins réels.
8. La messagerie de contact est locale : les messages restent dans la base du navigateur.

---

## 9. Technologies

- **HTML5** sémantique, **CSS3** (variables, grid, flexbox, animations discrètes), **JavaScript ES6+** (modules IIFE, classes).
- **jsPDF 2.5.2** et **Lucide** (icônes) servis **en local** depuis `assets/vendor/` — aucune dépendance réseau.
- **Manrope** et **Inter** auto-hébergées (`assets/fonts/`) — aucun appel à Google Fonts.
- Aucun framework (pas de React / Vue / Angular), aucun TypeScript, aucun backend, aucune base distante.

---

*Projet universitaire — PediCare, Tiaret (Algérie), 2026.*
