import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema';

export type Database = NodePgDatabase<typeof schema>;

export function createPoolConfig(connectionString: string): PoolConfig {
  const isNeonHost = connectionString.includes('neon.tech');
  const hasExplicitSslMode = /[?&]sslmode=/i.test(connectionString);

  return {
    connectionString,
    max: 10,
    idleTimeoutMillis: 20_000,
    connectionTimeoutMillis: 10_000,
    ...(isNeonHost && !hasExplicitSslMode ? { ssl: { rejectUnauthorized: true } } : {}),
  };
}

export function createDatabaseClient(connectionString: string): {
  pool: Pool;
  db: Database;
} {
  const pool = new Pool(createPoolConfig(connectionString));
  const db = drizzle(pool, { schema });
  return { pool, db };
}
