import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabaseClient } from './client';

loadEnv({ path: resolve(__dirname, '../../../../.env') });
loadEnv({ path: resolve(__dirname, '../../.env') });

async function runMigrations(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run migrations.');
  }

  const { pool, db } = createDatabaseClient(databaseUrl);

  try {
    await pool.query('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    await migrate(db, {
      migrationsFolder: resolve(__dirname, './migrations'),
    });
    console.log('Database migrations applied successfully.');
  } finally {
    await pool.end();
  }
}

runMigrations().catch((error: unknown) => {
  console.error('Migration failed:', error);
  process.exit(1);
});
