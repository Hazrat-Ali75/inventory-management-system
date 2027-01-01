import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, count, desc, eq, ilike, isNull, or, sql, type SQL } from 'drizzle-orm';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import { hashPassword } from '../common/auth/password.util';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { DbService } from '../db/db.service';
import { refreshTokens, users } from '../db/schema';
import type { CreateUserDto } from './dto/create-user.dto';
import type { QueryUsersDto } from './dto/query-users.dto';
import type { UpdateUserDto } from './dto/update-user.dto';

export type SafeUser = AuthenticatedUser;

const SAFE_USER_COLUMNS = {
  id: users.id,
  name: users.name,
  email: users.email,
  role: users.role,
  isActive: users.isActive,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
};

@Injectable()
export class UsersService {
  constructor(
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
  ) {}

  async findAll(query: QueryUsersDto): Promise<PaginatedResponse<SafeUser>> {
    const conditions: SQL[] = [];

    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(users.name, pattern),
        ilike(users.email, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    if (query.role) {
      conditions.push(eq(users.role, query.role));
    }

    if (query.isActive !== undefined) {
      conditions.push(eq(users.isActive, query.isActive));
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const offset = (query.page - 1) * query.limit;

    const [totalRow] = await this.dbService.db
      .select({ total: count() })
      .from(users)
      .where(whereClause);

    const rows = await this.dbService.db
      .select(SAFE_USER_COLUMNS)
      .from(users)
      .where(whereClause)
      .orderBy(desc(users.createdAt))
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

  async create(
    dto: CreateUserDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SafeUser> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const existing = await this.dbService.db
      .select({ id: users.id })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictException({
        code: 'EMAIL_ALREADY_EXISTS',
        message: 'A user with this email already exists.',
        details: { email: normalizedEmail },
      });
    }

    const passwordHash = await hashPassword(dto.password);

    return this.dbService.db.transaction(async (tx) => {
      const [created] = await tx
        .insert(users)
        .values({
          name: dto.name.trim(),
          email: normalizedEmail,
          passwordHash,
          role: dto.role,
          isActive: true,
        })
        .returning(SAFE_USER_COLUMNS);

      await this.auditService.log(
        {
          userId: actor.id,
          action: 'user.created',
          entityType: 'user',
          entityId: created.id,
          before: null,
          after: {
            id: created.id,
            name: created.name,
            email: created.email,
            role: created.role,
            isActive: created.isActive,
          },
          ip,
        },
        tx,
      );

      return created;
    });
  }

  async update(
    id: string,
    dto: UpdateUserDto,
    actor: AuthenticatedUser,
    ip: string | null,
  ): Promise<SafeUser> {
    if (
      dto.name === undefined &&
      dto.role === undefined &&
      dto.isActive === undefined &&
      dto.password === undefined
    ) {
      throw new BadRequestException({
        code: 'NO_CHANGES',
        message: 'At least one updatable field must be provided.',
        details: null,
      });
    }

    if (id === actor.id && dto.isActive === false) {
      throw new BadRequestException({
        code: 'CANNOT_DEACTIVATE_SELF',
        message: 'You cannot deactivate your own account.',
        details: null,
      });
    }

    if (id === actor.id && dto.role !== undefined && dto.role !== 'admin') {
      throw new BadRequestException({
        code: 'CANNOT_DEMOTE_SELF',
        message: 'You cannot remove your own admin role.',
        details: null,
      });
    }

    const nextPasswordHash =
      dto.password !== undefined ? await hashPassword(dto.password) : undefined;

    return this.dbService.db.transaction(async (tx) => {
      const [existing] = await tx
        .select(SAFE_USER_COLUMNS)
        .from(users)
        .where(eq(users.id, id))
        .limit(1);

      if (!existing) {
        throw new NotFoundException({
          code: 'USER_NOT_FOUND',
          message: 'User not found.',
          details: { id },
        });
      }

      const now = new Date();
      const updateFields: Partial<typeof users.$inferInsert> = {
        updatedAt: now,
      };
      if (dto.name !== undefined) {
        updateFields.name = dto.name.trim();
      }
      if (dto.role !== undefined) {
        updateFields.role = dto.role;
      }
      if (dto.isActive !== undefined) {
        updateFields.isActive = dto.isActive;
      }
      if (nextPasswordHash !== undefined) {
        updateFields.passwordHash = nextPasswordHash;
      }

      const [updated] = await tx
        .update(users)
        .set(updateFields)
        .where(eq(users.id, id))
        .returning(SAFE_USER_COLUMNS);

      if (dto.isActive === false) {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, id),
              isNull(refreshTokens.revokedAt),
            ),
          );
      }

      let action = 'user.updated';
      if (existing.isActive && dto.isActive === false) {
        action = 'user.deactivated';
      } else if (!existing.isActive && dto.isActive === true) {
        action = 'user.reactivated';
      }

      await this.auditService.log(
        {
          userId: actor.id,
          action,
          entityType: 'user',
          entityId: updated.id,
          before: {
            name: existing.name,
            email: existing.email,
            role: existing.role,
            isActive: existing.isActive,
          },
          after: {
            name: updated.name,
            email: updated.email,
            role: updated.role,
            isActive: updated.isActive,
            ...(nextPasswordHash ? { passwordReset: true } : {}),
          },
          ip,
        },
        tx,
      );

      return updated;
    });
  }
}
