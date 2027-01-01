import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { sql } from 'drizzle-orm';
import { hashPassword } from '../common/auth/password.util';
import { createDatabaseClient } from './client';
import { categories, invoiceCounters, users } from './schema';

loadEnv({ path: resolve(__dirname, '../../../../.env') });
loadEnv({ path: resolve(__dirname, '../../.env') });

const DEFAULT_CATEGORIES = ['General', 'Electronics', 'Office Supplies', 'Packaging'];

async function seed(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the seed script.');
  }

  const adminName = process.env.SEED_ADMIN_NAME ?? 'System Admin';
  const adminEmail = (process.env.SEED_ADMIN_EMAIL ?? 'admin@inventory.local')
    .trim()
    .toLowerCase();
  const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';

  const { pool, db } = createDatabaseClient(databaseUrl);

  try {
    const existingAdmin = await db
      .select({ id: users.id, email: users.email })
      .from(users)
      .where(sql`lower(${users.email}) = ${adminEmail}`)
      .limit(1);

    if (existingAdmin.length === 0) {
      const passwordHash = await hashPassword(adminPassword);

      await db.insert(users).values({
        name: adminName,
        email: adminEmail,
        passwordHash,
        role: 'admin',
        isActive: true,
      });
      console.log(`Seeded initial admin user: ${adminEmail}`);
    } else {
      console.log(`Admin user already exists: ${adminEmail}`);
    }

    for (const name of DEFAULT_CATEGORIES) {
      const existingCategory = await db
        .select({ id: categories.id })
        .from(categories)
        .where(sql`lower(${categories.name}) = ${name.toLowerCase()}`)
        .limit(1);

      if (existingCategory.length === 0) {
        await db.insert(categories).values({ name });
      }
    }

    const currentYear = new Date().getUTCFullYear();
    await db
      .insert(invoiceCounters)
      .values({ year: currentYear, lastNumber: 0 })
      .onConflictDoNothing({ target: invoiceCounters.year });

    console.log('Seed completed successfully.');
  } finally {
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
