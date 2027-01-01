import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { sql } from 'drizzle-orm';
import { Pool } from 'pg';
import { createDatabaseClient, type Database } from './client';
import type { AppConfig } from '../common/config/env.config';

@Injectable()
export class DbService implements OnModuleDestroy {
  private readonly logger = new Logger(DbService.name);
  private readonly pool: Pool;
  public readonly db: Database;

  constructor(configService: ConfigService<AppConfig, true>) {
    const databaseUrl = configService.get('databaseUrl', { infer: true });
    const { pool, db } = createDatabaseClient(databaseUrl);

    // Neon serverless scales idle connections to zero; prevent unhandled pool errors from crashing the API.
    pool.on('error', (error: Error) => {
      this.logger.warn(`PostgreSQL pool client error: ${error.message}`);
    });

    this.pool = pool;
    this.db = db;
  }

  async checkConnection(): Promise<boolean> {
    try {
      await this.db.execute(sql`SELECT 1`);
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Database health check failed: ${message}`);
      return false;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
