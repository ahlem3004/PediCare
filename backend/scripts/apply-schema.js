#!/usr/bin/env node
'use strict';

/**
 * Application du schéma sans dépendre du moteur Prisma.
 *
 * `prisma migrate deploy` fonctionne quand les binaires du moteur sont
 * téléchargés. Ce script applique directement la migration SQL de référence
 * (`prisma/migrations/0001_init/migration.sql`) via `pg`, puis renseigne la
 * table `_prisma_migrations` pour que Prisma considère la migration comme
 * déjà appliquée.
 *
 *   npm run db:push          → applique la migration si elle ne l'est pas
 *   npm run db:push -- --force → rejoue la migration même si elle existe
 *
 * Le script est idempotent : sans `--force`, il ne fait rien si le schéma est
 * déjà en place. Il refuse de s'exécuter en production sans confirmation.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { Client } = require('pg');
const dotenv = require('dotenv');

const ROOT = path.join(__dirname, '..');
dotenv.config({ path: path.join(ROOT, '.env') });

const MIGRATION_NAME = '0001_init';
const MIGRATION_PATH = path.join(ROOT, 'prisma', 'migrations', MIGRATION_NAME, 'migration.sql');

const args = process.argv.slice(2);
const force = args.includes('--force');

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL est absent. Renseignez backend/.env avant de continuer.');
  process.exit(1);
}

if (!fs.existsSync(MIGRATION_PATH)) {
  console.error(`Migration introuvable : ${MIGRATION_PATH}`);
  process.exit(1);
}

const sql = fs.readFileSync(MIGRATION_PATH, 'utf8');
const checksum = crypto.createHash('sha256').update(sql).digest('hex');

/** Nombre de tables applicatives déjà présentes. */
const countTables = async (client) => {
  const { rows } = await client.query(`
    SELECT count(*)::int AS n FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       AND table_name <> '_prisma_migrations'
  `);
  return rows[0].n;
};

const main = async () => {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();

  try {
    const existing = await countTables(client);
    if (existing > 0 && !force) {
      console.log(`Schéma déjà en place (${existing} tables) — rien à faire.`);
      console.log('Utilisez « npm run db:push -- --force » pour le reconstruire.');
      return;
    }

    if (process.env.NODE_ENV === 'production' && !force) {
      console.error('Application du schéma refusée en production sans l’option --force.');
      process.exitCode = 1;
      return;
    }

    console.log('• Application de la migration de référence…');
    await client.query(sql);
    const tables = await countTables(client);
    console.log(`  ${tables} tables créées.`);

    // Renseigne l'historique Prisma pour éviter un rejeu ultérieur.
    await client.query(`
      CREATE TABLE IF NOT EXISTS "_prisma_migrations" (
        "id"                    VARCHAR(36)   PRIMARY KEY NOT NULL,
        "checksum"              VARCHAR(64)   NOT NULL,
        "finished_at"           TIMESTAMPTZ,
        "migration_name"        VARCHAR(255)  NOT NULL,
        "logs"                  TEXT,
        "rolled_back_at"        TIMESTAMPTZ,
        "started_at"            TIMESTAMPTZ   NOT NULL DEFAULT now(),
        "applied_steps_count"   INTEGER       NOT NULL DEFAULT 0
      )
    `);
    const { rows } = await client.query(
      'SELECT 1 FROM "_prisma_migrations" WHERE "migration_name" = $1 AND "finished_at" IS NOT NULL',
      [MIGRATION_NAME],
    );
    if (!rows.length) {
      await client.query(
        `INSERT INTO "_prisma_migrations"
           ("id", "checksum", "finished_at", "migration_name", "applied_steps_count")
         VALUES (gen_random_uuid()::text, $1, now(), $2, 1)`,
        [checksum, MIGRATION_NAME],
      );
    }
    console.log('✓ Schéma appliqué et enregistré dans l’historique Prisma.');
  } finally {
    await client.end();
  }
};

main().catch((error) => {
  console.error('Échec de l’application du schéma :', error.message);
  process.exit(1);
});
