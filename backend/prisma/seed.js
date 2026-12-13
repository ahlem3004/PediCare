'use strict';

/**
 * Seed idempotent de démonstration.
 *
 * - Rejouable à volonté : chaque enregistrement est identifié par son e-mail
 *   (ou sa clé métier) puis créé ou mis à jour (`upsert`), jamais dupliqué.
 * - Aucune donnée réelle : patients et praticiens fictifs, mention explicite
 *   « démonstration » dans l'interface.
 * - Refusé en production (les comptes de démo ne doivent jamais y arriver).
 */
const path = require('node:path');
const dotenv = require('dotenv');

dotenv.config({ path: path.join(__dirname, '..', '.env') });

if (process.env.NODE_ENV === 'production') {
  console.error('Seed de démonstration refusé en production.');
  process.exit(1);
}

const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const bcrypt = require('bcryptjs');
const time = require('../src/lib/time');
const { PlanningService } = require('../src/services/planning.service');

const DATABASE_URL = process.env.DATABASE_URL
  || 'postgresql://pedicare:pedicare@127.0.0.1:5432/pedicare?schema=public';
const DEMO_PASSWORD = process.env.SEED_DEMO_PASSWORD || 'Pedicare2026';
const ROUNDS = Number(process.env.BCRYPT_ROUNDS || 10);

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: DATABASE_URL }) });

/* ------------------------------ Référentiel ----------------------------- */

const DOCTORS = [
  {
    email: 'amine.benali@pedicare.dz', firstName: 'Amine', lastName: 'Benali', phone: '0550 12 34 56',
    specialty: 'Pédiatrie générale', district: 'Centre-ville', clinic: 'Cabinet médical El Amel — 12, rue Emir Abdelkader',
    experience: 18, fee: 1500, photo: 'assets/img/doctor-1.jpg', inas: '14 2026 001',
    languages: ['Arabe', 'Français', 'Anglais'], hours: 'Dim – Jeu · 08:30 – 16:30', shift: 'morning',
    bio: "Pédiatre depuis plus de 18 ans à Tiaret, le Dr Benali assure le suivi médical complet des nouveau-nés, nourrissons et adolescents : croissance, vaccination, nutrition et pathologies courantes de l'enfance.",
    secretary: 'secretaire@pedicare.dz',
  },
  {
    email: 'sara.khelifi@pedicare.dz', firstName: 'Sara', lastName: 'Khelifi', phone: '0661 45 78 90',
    specialty: 'Pédiatrie & suivi infantile', district: 'Hai Essalem', clinic: 'Résidence El Wiam, Bâtiment B — Hai Essalem',
    experience: 12, fee: 1800, photo: 'assets/img/doctor-2.jpg', inas: '14 2026 002',
    languages: ['Arabe', 'Français'], hours: 'Dim – Jeu · 09:00 – 17:00', shift: 'afternoon',
    bio: "Spécialisée dans le suivi régulier du nourrisson et le conseil aux jeunes parents, la Dr Khelifi propose des consultations détaillées consacrées à la croissance, au sommeil, à l'allaitement et à la diversification alimentaire.",
    secretary: 'nawel.benziane@pedicare.dz',
  },
  {
    email: 'yacine.boudiaf@pedicare.dz', firstName: 'Yacine', lastName: 'Boudiaf', phone: '0770 23 45 61',
    specialty: 'Néonatologie', district: 'Frenda Road', clinic: 'Polyclinique Ibn Sina — Avenue des Frères Kaidi',
    experience: 15, fee: 2000, photo: 'assets/img/doctor-3.jpg', inas: '14 2026 003',
    languages: ['Arabe', 'Français'], hours: 'Dim – Jeu · 08:00 – 15:30', shift: 'morning',
    bio: 'Néonatologue attaché à la maternité de Tiaret, le Dr Boudiaf accompagne les nouveau-nés prématurés et les familles lors des premières semaines de vie, avec un suivi rapproché et rassurant.',
  },
  {
    email: 'nadia.meziane@pedicare.dz', firstName: 'Nadia', lastName: 'Meziane', phone: '0554 87 21 09',
    specialty: 'Pédiatrie & allergies', district: 'Boulevard Mohamed V', clinic: 'Cabinet Les Oliviers — 45, boulevard Mohamed V',
    experience: 9, fee: 1700, photo: 'assets/img/doctor-4.jpg', inas: '14 2026 004',
    languages: ['Arabe', 'Français'], hours: 'Dim – Jeu · 09:30 – 16:00', shift: 'mixed',
    bio: "Le Dr Meziane reçoit les enfants présentant des allergies alimentaires, de l'asthme ou des dermatites atopiques, et réalise le bilan allergologique initial avec un accompagnement personnalisé.",
  },
  {
    email: 'karim.belhadj@pedicare.dz', firstName: 'Karim', lastName: 'Belhadj', phone: '0662 33 44 77',
    specialty: 'Pédiatrie & gastro-entérologie', district: 'Zaâroura', clinic: 'Cabinet Zaâroura Santé — Cité Zaâroura, local 3',
    experience: 21, fee: 1900, photo: 'assets/img/doctor-5.jpg', inas: '14 2026 005',
    languages: ['Arabe', 'Français', 'Anglais'], hours: 'Dim – Mer · 08:30 – 15:00', shift: 'morning',
    bio: "Pédiatre gastro-entérologue, le Dr Belhadj prend en charge les troubles digestifs du nourrisson, les reflux, les intolérances alimentaires et les douleurs abdominales récurrentes chez l'enfant.",
    closedWeekdays: [4],
  },
  {
    email: 'imane.saidi@pedicare.dz', firstName: 'Imane', lastName: 'Saïdi', phone: '0779 56 12 30',
    specialty: 'Pédiatrie & neurologie', district: 'Aïn Dheb', clinic: 'Centre médical Aïn Dheb — 8, rue des Oliviers',
    experience: 7, fee: 2200, photo: 'assets/img/doctor-6.jpg', inas: '14 2026 006',
    languages: ['Arabe', 'Français'], hours: 'Dim – Jeu · 10:00 – 17:30', shift: 'afternoon',
    bio: "Le Dr Saïdi s'intéresse au développement psychomoteur de l'enfant, aux troubles du sommeil et aux suivis neurologiques pédiatriques, en lien avec les orthophonistes et psychologues de Tiaret.",
  },
];

const PENDING_DOCTORS = [
  {
    email: 'mourad.talbi@pedicare.dz', firstName: 'Mourad', lastName: 'Talbi', phone: '0553 66 77 88',
    specialty: 'Pédiatrie générale', district: 'Hai Kermane', clinic: 'Cabinet Hai Kermane — 21, rue des Écoles',
    experience: 11, fee: 1600, inas: '14 2026 007', shift: 'morning', languages: ['Arabe', 'Français'],
    hours: 'Dim – Jeu · 08:30 – 16:00',
    bio: "Demande d'inscription de démonstration en attente de validation par l'administrateur.",
  },
  {
    email: 'rym.hachemi@pedicare.dz', firstName: 'Rym', lastName: 'Hachemi', phone: '0774 12 90 45',
    specialty: 'Pédiatrie & suivi infantile', district: 'Aïn Dheb', clinic: 'Cabinet Aïn Dheb — 3, rue des Jardins',
    experience: 4, fee: 1500, inas: '14 2026 008', shift: 'afternoon', languages: ['Arabe', 'Français'],
    hours: 'Dim – Jeu · 09:00 – 16:30',
    bio: "Demande d'inscription de démonstration en attente de validation.",
  },
];

const PATIENTS = [
  ['Rayan', 'Hadj', 'Karim Hadj', '0555 10 20 30'],
  ['Nour', 'Belaïd', 'Samira Belaïd', '0661 44 55 66'],
  ['Adam', 'Cherifi', 'Mohamed Cherifi', '0770 88 99 11'],
  ['Lyna', 'Zerrouki', 'Hafida Zerrouki', '0556 77 33 22'],
  ['Ilyes', 'Benamara', 'Sofiane Benamara', '0662 11 22 33'],
  ['Manel', 'Saidi', 'Rachida Saidi', '0771 22 33 44'],
  ['Anis', 'Tounsi', 'Leila Tounsi', '0550 99 88 77'],
  ['Meriem', 'Guettaf', 'Nassim Guettaf', '0663 45 67 89'],
  ['Zakaria', 'Aissaoui', 'Yamina Aissaoui', '0772 34 56 78'],
  ['Salsabil', 'Kadri', 'Amine Kadri', '0554 56 78 90'],
  ['Abdelrahmane', 'Merzouk', 'Kheira Merzouk', '0665 12 34 56'],
  ['Hiba', 'Bendjelloul', 'Farouk Bendjelloul', '0773 98 76 54'],
];

/* ------------------------------ Utilitaires ----------------------------- */

/** PRNG déterministe : le seed produit toujours le même jeu de démonstration. */
const mulberry = (seedValue) => () => {
  let seed = seedValue;
  seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const iso = (date) => date.toISOString().slice(0, 10);
const addDays = (days) => iso(time.isoToDate(time.addDaysISO(time.toISODate(), days)));

const scheduleRows = (shift, closedWeekdays = [5]) => {
  const times = PlanningService.shiftTimes(shift);
  return [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
    weekday,
    isOpen: !closedWeekdays.includes(weekday),
    slots: closedWeekdays.includes(weekday) ? [] : times,
  }));
};

/* --------------------------------- Seed -------------------------------- */

const upsertUser = async (data) => {
  const existing = await prisma.user.findFirst({ where: { email: { equals: data.email, mode: 'insensitive' } } });
  if (existing) {
    return prisma.user.update({ where: { id: existing.id }, data: { ...data, id: undefined } });
  }
  return prisma.user.create({ data });
};

const seedDoctor = async (doctor, { status = 'ACTIVE', validationStatus = 'ACTIVE', visible = true } = {}) => {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, ROUNDS);

  const user = await upsertUser({
    email: doctor.email,
    passwordHash,
    firstName: doctor.firstName,
    lastName: doctor.lastName,
    phone: doctor.phone,
    address: doctor.clinic,
    role: 'PEDIATRE',
    status,
    isDemo: true,
    photo: doctor.photo || '',
  });

  await prisma.pediatrician.upsert({
    where: { userId: user.id },
    create: {
      userId: user.id,
      specialty: doctor.specialty,
      clinic: doctor.clinic,
      district: doctor.district,
      experienceYears: doctor.experience,
      fee: doctor.fee,
      inas: doctor.inas || '',
      hoursLabel: doctor.hours,
      bio: doctor.bio,
      languages: doctor.languages,
      validationStatus,
      visible,
      shift: doctor.shift,
      validatedAt: validationStatus === 'ACTIVE' ? new Date() : null,
    },
    update: {
      specialty: doctor.specialty,
      clinic: doctor.clinic,
      district: doctor.district,
      experienceYears: doctor.experience,
      fee: doctor.fee,
      inas: doctor.inas || '',
      hoursLabel: doctor.hours,
      bio: doctor.bio,
      languages: doctor.languages,
      validationStatus,
      visible,
      shift: doctor.shift,
    },
  });

  const schedules = scheduleRows(doctor.shift, doctor.closedWeekdays || [5]);
  for (const row of schedules) {
    // eslint-disable-next-line no-await-in-loop
    const existingSchedule = await prisma.schedule.findFirst({
      where: { pediatricianUserId: user.id, weekday: row.weekday },
    });
    if (existingSchedule) {
      // eslint-disable-next-line no-await-in-loop
      await prisma.schedule.update({
        where: { id: existingSchedule.id },
        data: { isOpen: row.isOpen, slots: row.slots },
      });
    } else {
      // eslint-disable-next-line no-await-in-loop
      await prisma.schedule.create({
        data: { pediatricianUserId: user.id, weekday: row.weekday, isOpen: row.isOpen, slots: row.slots },
      });
    }
  }

  return user;
};

const seedParent = async ({ email, firstName, lastName, phone, address }) => {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, ROUNDS);
  const user = await upsertUser({
    email, passwordHash, firstName, lastName, phone, address,
    role: 'PARENT', status: 'ACTIVE', isDemo: true,
  });
  await prisma.parent.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  return user;
};

const upsertChild = async (parentId, { firstName, lastName, birthYear, birthMonthDay, sex, weightKg, bloodType, notes }) => {
  const existing = await prisma.child.findFirst({ where: { parentId, firstName, lastName } });
  const birthDate = new Date(`${new Date().getFullYear() - birthYear}-${birthMonthDay}T00:00:00.000Z`);
  const data = { parentId, firstName, lastName, birthDate, sex, weightKg, bloodType, notes };
  if (existing) return prisma.child.update({ where: { id: existing.id }, data });
  return prisma.child.create({ data });
};

const ensureSlot = async (doctorId, date, slotTime) => {
  const dateValue = time.isoToDate(date);
  const existing = await prisma.appointmentSlot.findFirst({
    where: { pediatricianUserId: doctorId, date: dateValue, time: slotTime },
  });
  if (existing) return existing;
  return prisma.appointmentSlot.create({
    data: { pediatricianUserId: doctorId, date: dateValue, time: slotTime },
  });
};

/**
 * Crée un rendez-vous de démonstration s'il n'en existe pas déjà un sur le
 * créneau. Passe par Prisma (les triggers PostgreSQL synchronisent le créneau).
 */
const upsertAppointment = async ({
  code, doctorId, date, slotTime, parentId = null, childId = null, childName, parentName,
  phone = '', motif, status, source = 'PARENT', fee, completed = false,
}) => {
  const existing = await prisma.appointment.findFirst({
    where: {
      OR: [
        { code },
        { date: time.isoToDate(date), time: slotTime, pediatricianId: doctorId },
      ],
    },
  });
  if (existing) return existing;

  const slot = await ensureSlot(doctorId, date, slotTime);
  if (slot.status !== 'OPEN') {
    // Le créneau est déjà pris par un autre rendez-vous de démonstration.
    const taken = await prisma.appointment.findUnique({ where: { slotId: slot.id } });
    if (taken) return taken;
  }
  const doctor = await prisma.pediatrician.findUnique({ where: { userId: doctorId }, include: { user: true } });

  return prisma.appointment.create({
    data: {
      code,
      slotId: slot.id,
      pediatricianId: doctorId,
      parentId,
      childId,
      date: time.isoToDate(date),
      time: slotTime,
      motif,
      status,
      source,
      childName,
      parentName,
      childPhone: phone,
      doctorName: `Dr. ${doctor.user.firstName} ${doctor.user.lastName}`,
      clinicName: doctor.clinic,
      fee: fee ?? doctor.fee,
      completedAt: completed ? new Date(`${date}T${slotTime}:00.000Z`) : null,
    },
  });
};

const ensureNotification = async (userId, { type, title, message }) => {
  const existing = await prisma.notification.findFirst({ where: { userId, title } });
  if (existing) return existing;
  return prisma.notification.create({ data: { userId, type, title, message } });
};

const main = async () => {
  const startedAt = Date.now();
  console.log('Seed PediCare — base :', DATABASE_URL.replace(/:\/\/[^@]*@/, '://***@'));

  /* 1. Administrateur (jamais créé via l'API publique). */
  const adminPassword = await bcrypt.hash(DEMO_PASSWORD, ROUNDS);
  const admin = await upsertUser({
    email: 'admin@pedicare.dz',
    passwordHash: adminPassword,
    firstName: 'Lynda',
    lastName: 'Ferhat',
    phone: '0550 00 00 01',
    address: 'Cité administrative, Tiaret',
    role: 'ADMIN',
    status: 'ACTIVE',
    isDemo: true,
  });
  await prisma.administrator.upsert({ where: { userId: admin.id }, create: { userId: admin.id }, update: {} });

  /* 2. Pédiatres actifs. */
  const doctorUsers = {};
  for (const doctor of DOCTORS) {
    // eslint-disable-next-line no-await-in-loop
    doctorUsers[doctor.email] = await seedDoctor(doctor);
  }

  /* 3. Pédiatres en attente de validation. */
  for (const doctor of PENDING_DOCTORS) {
    // eslint-disable-next-line no-await-in-loop
    doctorUsers[doctor.email] = await seedDoctor(doctor, {
      status: 'PENDING', validationStatus: 'PENDING', visible: false,
    });
  }

  /* 4. Secrétaires rattachées à leur cabinet. */
  const secretaryPassword = await bcrypt.hash(DEMO_PASSWORD, ROUNDS);
  const secretaries = [
    { email: 'secretaire@pedicare.dz', firstName: 'Leila', lastName: 'Hamdi', phone: '0552 34 56 78', address: 'Centre-ville, Tiaret', doctor: 'amine.benali@pedicare.dz' },
    { email: 'nawel.benziane@pedicare.dz', firstName: 'Nawel', lastName: 'Benziane', phone: '0664 55 66 77', address: 'Hai Essalem, Tiaret', doctor: 'sara.khelifi@pedicare.dz' },
  ];
  const secretaryUsers = {};
  for (const secretary of secretaries) {
    // eslint-disable-next-line no-await-in-loop
    const user = await upsertUser({
      email: secretary.email,
      passwordHash: secretaryPassword,
      firstName: secretary.firstName,
      lastName: secretary.lastName,
      phone: secretary.phone,
      address: secretary.address,
      role: 'SECRETAIRE',
      status: 'ACTIVE',
      isDemo: true,
    });
    // eslint-disable-next-line no-await-in-loop
    await prisma.secretary.upsert({
      where: { userId: user.id },
      create: { userId: user.id, pediatricianUserId: doctorUsers[secretary.doctor].id },
      update: { pediatricianUserId: doctorUsers[secretary.doctor].id },
    });
    secretaryUsers[secretary.email] = user;
  }

  /* 5. Parents et enfants. */
  const parent = await seedParent({
    email: 'parent@pedicare.dz', firstName: 'Amina', lastName: 'Bouzidi',
    phone: '0551 23 45 67', address: 'Cité 200 Logements, Bt 4, Tiaret',
  });
  const parent2 = await seedParent({
    email: 'samira.belaid@pedicare.dz', firstName: 'Samira', lastName: 'Belaïd',
    phone: '0661 44 55 66', address: 'Hai Essalem, Tiaret',
  });

  const yacine = await upsertChild(parent.id, {
    firstName: 'Yacine', lastName: 'Bouzidi', birthYear: 6, birthMonthDay: '04-12',
    sex: 'M', weightKg: 21, bloodType: 'O+', notes: 'Allergie légère aux arachides.',
  });
  const lina = await upsertChild(parent.id, {
    firstName: 'Lina', lastName: 'Bouzidi', birthYear: 3, birthMonthDay: '09-03',
    sex: 'F', weightKg: 14, bloodType: 'A+', notes: '',
  });
  await upsertChild(parent2.id, {
    firstName: 'Nour', lastName: 'Belaïd', birthYear: 2, birthMonthDay: '01-22',
    sex: 'F', weightKg: 12, bloodType: 'B+', notes: '',
  });

  /* 6. Créneaux publiés pour les 21 prochains jours. */
  const planning = new PlanningService();
  let slotCount = 0;
  for (const doctor of DOCTORS) {
    // eslint-disable-next-line no-await-in-loop
    slotCount += await planning.generateSlots(doctorUsers[doctor.email].id, 21);
  }
  console.log(`  créneaux publiés : ${slotCount}`);

  /* 7. Rendez-vous de démonstration (codes fixes). */
  const docAmine = doctorUsers['amine.benali@pedicare.dz'].id;
  const docSara = doctorUsers['sara.khelifi@pedicare.dz'].id;
  const docYacine = doctorUsers['yacine.boudiaf@pedicare.dz'].id;

  const today = time.toISODate();
  const inTwoDays = time.addDaysISO(today, 2);
  const inFourDays = time.addDaysISO(today, 4);
  const completedDate = time.addDaysISO(today, -9);
  const cancelledDate = time.addDaysISO(today, -16);

  const appt1 = await upsertAppointment({
    code: 'PC-DEMO-4K7M', doctorId: docAmine, date: inTwoDays, slotTime: '09:30',
    parentId: parent.id, childId: yacine.id, childName: 'Yacine Bouzidi', parentName: 'Amina Bouzidi',
    phone: parent.phone, motif: 'Contrôle de croissance et vaccination', status: 'CONFIRMED',
  });
  const appt2 = await upsertAppointment({
    code: 'PC-DEMO-8T2Q', doctorId: docSara, date: inFourDays, slotTime: '14:30',
    parentId: parent.id, childId: lina.id, childName: 'Lina Bouzidi', parentName: 'Amina Bouzidi',
    phone: parent.phone, motif: 'Consultation pour fièvre persistante', status: 'PENDING',
  });
  const appt3 = await upsertAppointment({
    code: 'PC-DEMO-1Z9A', doctorId: docYacine, date: completedDate, slotTime: '10:00',
    parentId: parent.id, childId: yacine.id, childName: 'Yacine Bouzidi', parentName: 'Amina Bouzidi',
    phone: parent.phone, motif: 'Suivi du nourrisson', status: 'COMPLETED', completed: true,
  });
  const appt4 = await upsertAppointment({
    code: 'PC-DEMO-6B3C', doctorId: docAmine, date: cancelledDate, slotTime: '11:00',
    parentId: parent.id, childId: lina.id, childName: 'Lina Bouzidi', parentName: 'Amina Bouzidi',
    phone: parent.phone, motif: 'Consultation', status: 'CANCELLED',
  });

  /* 8. Évaluation sur le rendez-vous terminé. */
  const existingEvaluation = await prisma.evaluation.findUnique({ where: { appointmentId: appt3.id } });
  if (!existingEvaluation) {
    await prisma.evaluation.create({
      data: {
        appointmentId: appt3.id,
        parentId: parent.id,
        pediatricianUserId: docYacine,
        rating: 5,
        comment: "Médecin très à l'écoute, explications claires et rassurantes. Le cabinet est propre et l'accueil agréable.",
        authorName: 'Amina Bouzidi',
      },
    });
  }

  /* 9. Avis publics (patients hors plateforme) — un avis par cabinet minimum. */
  const REVIEWS = [
    { doctor: docAmine, rating: 5, name: 'Karim Hadj', text: "Un pédiatre patient et très professionnel. Mon fils n'a plus peur d'aller chez le médecin !" },
    { doctor: docAmine, rating: 4, name: 'Samira Belaïd', text: "Bon accueil, temps d'attente raisonnable. Explications détaillées sur le traitement." },
    { doctor: docAmine, rating: 5, name: 'Mohamed Cherifi', text: 'Suivi sérieux depuis la naissance de notre fille. Nous recommandons vivement.' },
    { doctor: doctorUsers['sara.khelifi@pedicare.dz'].id, rating: 5, name: 'Hafida Zerrouki', text: "Docteure très douce avec les enfants, elle prend le temps d'écouter les parents." },
    { doctor: doctorUsers['sara.khelifi@pedicare.dz'].id, rating: 5, name: 'Leila Tounsi', text: 'Conseils précieux pour la diversification alimentaire. Merci beaucoup !' },
    { doctor: doctorUsers['yacine.boudiaf@pedicare.dz'].id, rating: 5, name: 'Sofiane Benamara', text: 'Excellent néonatologue, rassurant et disponible. Un vrai soutien après la naissance.' },
    { doctor: doctorUsers['nadia.meziane@pedicare.dz'].id, rating: 4, name: 'Yamina Aissaoui', text: 'Bilan allergologique complet et bien expliqué. Cabinet moderne.' },
    { doctor: doctorUsers['nadia.meziane@pedicare.dz'].id, rating: 5, name: 'Amine Kadri', text: 'Enfin un médecin qui prend le temps d’expliquer chaque étape du traitement.' },
    { doctor: doctorUsers['karim.belhadj@pedicare.dz'].id, rating: 5, name: 'Kheira Merzouk', text: 'Problème digestif de mon fils résolu après des mois d’errance. Merci docteur.' },
    { doctor: doctorUsers['imane.saidi@pedicare.dz'].id, rating: 4, name: 'Farouk Bendjelloul', text: 'Bonne prise en charge du suivi neurologique, rendez-vous ponctuels.' },
  ];

  for (let index = 0; index < REVIEWS.length; index += 1) {
    const review = REVIEWS[index];
    const existing = await prisma.evaluation.findFirst({
      where: { pediatricianUserId: review.doctor, authorName: review.name },
    });
    if (existing) continue;
    // Chaque avis public est rattaché à une consultation terminée du cabinet
    // (un rendez-vous de démonstration créé pour l'occasion).
    const date = time.addDaysISO(today, -(index + 2));
    const patient = PATIENTS[index % PATIENTS.length];
    // eslint-disable-next-line no-await-in-loop
    const appointment = await upsertAppointment({
      doctorId: review.doctor, date, slotTime: '09:00', status: 'COMPLETED', completed: true,
      code: `PC-REV${String(index + 1).padStart(3, '0')}`,
      childName: `${patient[0]} ${patient[1]}`, parentName: patient[2], phone: patient[3],
      motif: 'Consultation', source: 'SECRETAIRE',
    });
    // eslint-disable-next-line no-await-in-loop
    await prisma.evaluation.create({
      data: {
        appointmentId: appointment.id,
        pediatricianUserId: review.doctor,
        rating: review.rating,
        comment: review.text,
        authorName: review.name,
        createdAt: new Date(Date.now() - (index + 2) * 2 * 86_400_000),
      },
    });
  }

  /* 10. Activité de démonstration par cabinet (agendas réalistes). */
  const rand = mulberry(20261213);
  for (let doctorIndex = 0; doctorIndex < DOCTORS.length; doctorIndex += 1) {
    const doctor = doctorUsers[DOCTORS[doctorIndex].email].id;
    for (let index = 0; index < 4; index += 1) {
      const offset = 1 + Math.floor(rand() * 9);
      const date = time.addDaysISO(today, offset);
      // eslint-disable-next-line no-await-in-loop
      const openSlots = await prisma.appointmentSlot.findMany({
        where: { pediatricianUserId: doctor, date: time.isoToDate(date), status: 'OPEN' },
      });
      if (!openSlots.length) continue;
      const chosen = openSlots[Math.floor(rand() * openSlots.length)];
      const patient = PATIENTS[(doctorIndex * 4 + index) % PATIENTS.length];
      // eslint-disable-next-line no-await-in-loop
      await upsertAppointment({
        doctorId: doctor,
        date,
        slotTime: chosen.time,
        status: ['CONFIRMED', 'CONFIRMED', 'PENDING', 'CONFIRMED'][index % 4],
        childName: `${patient[0]} ${patient[1]}`,
        parentName: patient[2],
        phone: patient[3],
        motif: ['Consultation', 'Vaccination', 'Suivi de croissance', 'Contrôle post-traitement'][index % 4],
        code: `PC-DEMO-${String(doctorIndex + 1).padStart(2, '0')}${String(index + 1).padStart(2, '0')}`,
        source: 'SECRETAIRE',
      });
    }
  }

  /* 11. Notifications de démonstration. */
  await ensureNotification(parent.id, {
    type: 'APPOINTMENT', title: 'Rendez-vous confirmé',
    message: `Votre rendez-vous avec le Dr. Amine Benali est confirmé le ${time.formatShortFR(time.dateToISO(appt1.date))} à ${appt1.time}.`,
  });
  await ensureNotification(parent.id, {
    type: 'REMINDER', title: 'Rappel de rendez-vous',
    message: `N'oubliez pas d'apporter le carnet de vaccination de Yacine le ${time.formatShortFR(time.dateToISO(appt1.date))}.`,
  });
  await ensureNotification(parent.id, {
    type: 'INFO', title: 'Bienvenue sur PediCare',
    message: 'Votre espace parent de démonstration est prêt : ajoutez vos enfants et réservez un créneau en quelques clics.',
  });
  await ensureNotification(docAmine, {
    type: 'APPOINTMENT', title: 'Nouvelle réservation',
    message: `Amina Bouzidi a réservé un créneau le ${time.formatShortFR(time.dateToISO(appt1.date))} à ${appt1.time} pour Yacine Bouzidi.`,
  });
  await ensureNotification(docAmine, {
    type: 'INFO', title: 'Planning de la semaine',
    message: 'Votre planning de démonstration a été généré automatiquement pour les 21 prochains jours.',
  });
  await ensureNotification(secretaryUsers['secretaire@pedicare.dz'].id, {
    type: 'APPOINTMENT', title: 'Rendez-vous du jour',
    message: 'La liste des patients du jour a été actualisée.',
  });
  await ensureNotification(admin.id, {
    type: 'SYSTEM', title: 'Demandes en attente',
    message: '2 demandes d’inscription de pédiatres attendent une validation.',
  });

  /* 12. Message de contact public. */
  const existingMessage = await prisma.contactMessage.findFirst({ where: { email: 'sofiane.benamara@example.dz' } });
  if (!existingMessage) {
    await prisma.contactMessage.create({
      data: {
        name: 'Sofiane Benamara',
        email: 'sofiane.benamara@example.dz',
        subject: 'Question sur la prise de rendez-vous',
        message: 'Bonjour, est-il possible de prendre un rendez-vous pour un enfant de 6 ans vu par le Dr Benali ? Merci.',
        read: true,
      },
    });
  }

  /* 13. Récapitulatif. */
  const [users, children, appointments, evaluations, slots, notificationsCount] = await Promise.all([
    prisma.user.count(),
    prisma.child.count(),
    prisma.appointment.count(),
    prisma.evaluation.count(),
    prisma.appointmentSlot.count(),
    prisma.notification.count(),
  ]);

  console.log('\nSeed terminé en', `${Date.now() - startedAt} ms`);
  console.table({ utilisateurs: users, enfants: children, rendezVous: appointments, evaluations, creneaux: slots, notifications: notificationsCount });
  console.log('\nComptes de démonstration (mot de passe : %s)', DEMO_PASSWORD);
  console.log('  admin@pedicare.dz · parent@pedicare.dz · amine.benali@pedicare.dz · secretaire@pedicare.dz');
  console.log('\nRendez-vous de démonstration : PC-DEMO-4K7M, PC-DEMO-8T2Q, PC-DEMO-1Z9A, PC-DEMO-6B3C');
  console.log('Rappel : données fictives, système non certifié — démonstration locale uniquement.');
};

main()
  .catch((error) => {
    console.error('Seed interrompu :', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
