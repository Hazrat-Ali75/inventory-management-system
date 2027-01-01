import { Injectable } from '@nestjs/common';
import { and, count, desc, eq, gte, lte, type SQL } from 'drizzle-orm';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import { auditLogs, users } from '../db/schema';
import type {
  AuditDbExecutor,
  AuditLogItem,
  CreateAuditLogInput,
} from './audit.types';
import type { QueryAuditLogsDto } from './dto/query-audit-logs.dto';

const SENSITIVE_KEYS = new Set([
  'password',
  'passwordhash',
  'password_hash',
  'tokenhash',
  'token_hash',
  'accesstoken',
  'access_token',
  'refreshtoken',
  'refresh_token',
]);

export function sanitizeAuditSnapshot(
  value: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!value) {
    return null;
  }

  const clean: Record<string, unknown> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (SENSITIVE_KEYS.has(key.toLowerCase())) {
      continue;
    }

    if (entry instanceof Date) {
      clean[key] = entry.toISOString();
    } else if (
      entry !== null &&
      typeof entry === 'object' &&
      !Array.isArray(entry)
    ) {
      clean[key] = sanitizeAuditSnapshot(entry as Record<string, unknown>);
    } else {
      clean[key] = entry;
    }
  }

  return clean;
}

@Injectable()
export class AuditService {
  constructor(private readonly dbService: DbService) {}

  async log(
    input: CreateAuditLogInput,
    executor: AuditDbExecutor = this.dbService.db,
  ): Promise<{ id: string; createdAt: Date }> {
    const [created] = await executor
      .insert(auditLogs)
      .values({
        userId: input.userId ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId ?? null,
        before: sanitizeAuditSnapshot(input.before),
        after: sanitizeAuditSnapshot(input.after),
        ip: input.ip ? input.ip.slice(0, 64) : null,
      })
      .returning({ id: auditLogs.id, createdAt: auditLogs.createdAt });

    return created;
  }

  async findAll(
    query: QueryAuditLogsDto,
  ): Promise<PaginatedResponse<AuditLogItem>> {
    const conditions: SQL[] = [];

    if (query.userId) {
      conditions.push(eq(auditLogs.userId, query.userId));
    }
    if (query.entityType) {
      conditions.push(eq(auditLogs.entityType, query.entityType));
    }
    if (query.entityId) {
      conditions.push(eq(auditLogs.entityId, query.entityId));
    }
    if (query.action) {
      conditions.push(eq(auditLogs.action, query.action));
    }
    if (query.from) {
      conditions.push(gte(auditLogs.createdAt, new Date(query.from)));
    }
    if (query.to) {
      conditions.push(lte(auditLogs.createdAt, new Date(query.to)));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(auditLogs)
      .where(whereClause);

    const rows = await this.dbService.db
      .select({
        id: auditLogs.id,
        userId: auditLogs.userId,
        userName: users.name,
        userEmail: users.email,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        entityId: auditLogs.entityId,
        before: auditLogs.before,
        after: auditLogs.after,
        ip: auditLogs.ip,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(whereClause)
      .orderBy(desc(auditLogs.createdAt))
      .limit(query.limit)
      .offset(offset);

    return {
      data: rows,
      meta: {
        page: query.page,
        limit: query.limit,
        total: Number(totalRow?.total ?? 0),
      },
    };
  }
}
