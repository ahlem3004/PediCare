#!/usr/bin/env node
'use strict';

/**
 * Réinitialisation de la base PediCare.
 *
 *   npm run db:reset            → schéma + données de démonstration
 *   npm run db:reset -- --empty → schéma seul (aucune donnée)
 *
 * Le script reconstruit le schéma public à partir de la migration de référence
 * puis rejoue le seed idempotent. Il refuse de s'exécuter en production et
 * demande une confirmation explicite dès que la base contient des données.
 *
 * Utilisation typique :
 *   DATABASE_URL="postgresql://postgres@127.0.0.1:5432/pedicare?schema=public" \
 *     npm run db:reset
 */
const fs = require('node:fs');
const path = require('node:path');
const readline = require('node:readline/promises');
const { Client } = require('pg');
const dotenv = require('dotenv');

const ROOT = path.join(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const args = process.argv.slice(2);
const empty = args.includes('--empty');
const assumeYes = args.includes('--yes') || args.includes('-y');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL est absent. Renseignez backend/.env avant de continuer.');
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') {
  console.error('Réinitialisation refusée en production.');
  process.exit(1);
}

const migrationPath = path.join(ROOT, 'prisma', 'migrations', '0001_init', 'migration.sql');
if (!fs.existsSync(migrationPath)) {
  console.error(`Migration introuvable : ${migrationPath}`);
  process.exit(1);
}

/** Message lisible sans révéler le mot de passe. */
const describe = (url) => {
  try {
    const parsed = new URL(url);
    return `${parsed.hostname}:${parsed.port || 5432}${parsed.pathname}`;
  } catch {
    return '(URL illisible)';
  }
};

const confirm = async (question) => {
  if (assumeYes) return true;
  if (!process.stdin.isTTY) return true;
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const answer = await rl.question(question);
  rl.close();
  return /^o(ui)?$/i.test(answer.trim());
};

const main = async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const { rows } = await client.query(`
      SELECT count(*)::int AS n FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
    `);
    const hasSchema = rows[0].n > 0;

    if (hasSchema) {
      console.log(`Base ciblée : ${describe(databaseUrl)}`);
      console.log('⚠️  Toutes les données actuelles seront supprimées (schéma public reconstruit).');
      const ok = await confirm('Confirmer la réinitialisation ? (oui/non) ');
      if (!ok) {
        console.log('Abandon : aucune donnée n’a été modifiée.');
        return;
      }
    }

    console.log('• Suppression du schéma public…');
    await client.query('DROP SCHEMA IF EXISTS public CASCADE');
    await client.query('CREATE SCHEMA public');

    console.log('• Application de la migration de référence…');
    const sql = fs.readFileSync(migrationPath, 'utf8');
    await client.query(sql);
    console.log('  schéma créé.');
  } finally {
    await client.end();
  }

  if (empty) {
    console.log('✔ Base vide prête (option --empty).');
  } else {
    console.log('• Insertion des données de démonstration…');
    const { execFileSync } = require('node:child_process');
    try {
      execFileSync(process.execPath, [path.join(ROOT, 'prisma', 'seed.js')], {
        env: { ...process.env, DATABASE_URL: databaseUrl },
        stdio: 'inherit',
      });
      console.log('✔ Base réinitialisée avec les données de démonstration.');
    } catch (error) {
      console.error('Le seed a échoué :', error.message);
      process.exitCode = 1;
      return;
    }
  }

  console.log('');
  console.log('Comptes de démonstration (mot de passe : voir SEED_DEMO_PASSWORD) :');
  ['admin@pedicare.dz', 'parent@pedicare.dz', 'amine.benali@pedicare.dz', 'secretaire@pedicare.dz']
    .forEach((email) => console.log(`  • ${email}`));
  console.log('');
  console.log('Rappel : données fictives, système non certifié — démonstration locale uniquement.');
};

main().catch((error) => {
  console.error('Échec de la réinitialisation :', error.message);
  process.exit(1);
});
