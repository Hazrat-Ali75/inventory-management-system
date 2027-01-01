import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { AuditService } from '../src/audit/audit.service';
import type { AuditLogItem, CreateAuditLogInput } from '../src/audit/audit.types';
import { AuthService } from '../src/auth/auth.service';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { hashPassword } from '../src/common/auth/password.util';
import {
  hashToken,
  signJwt,
  verifyJwt,
} from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import type { UserRole } from '../src/db/schema';
import { UsersService } from '../src/users/users.service';

interface StoredUser extends AuthenticatedUser {
  passwordHash: string;
}

interface StoredRefreshToken {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

/**
 * Full HTTP RBAC, Auth Cookie, Token Rotation, Deactivation, and Audit E2E suite.
 * Exercises the real NestJS app, ValidationPipe, GlobalExceptionFilter,
 * JwtAuthGuard, RolesGuard, LoginRateLimitGuard, AuthController, UsersController,
 * and AuditController across all three roles (Admin, Manager, Staff) without
 * requiring network access in CI.
 */
describe('Phase 2: Auth, Roles & Audit HTTP flows (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const refreshSecret = 'test-refresh-secret-minimum-32-characters-long';

  const usersStore = new Map<string, StoredUser>();
  const refreshStore = new Map<string, StoredRefreshToken>();
  const auditStore: AuditLogItem[] = [];

  let adminUser: StoredUser;
  let managerUser: StoredUser;
  let staffUser: StoredUser;

  function toSafeUser(u: StoredUser): AuthenticatedUser {
    return {
      id: u.id,
      name: u.name,
      email: u.email,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    };
  }

  function extractCookieValue(
    setCookieHeader: string[] | string | undefined,
    cookieName: string,
  ): string | undefined {
    const cookies = Array.isArray(setCookieHeader)
      ? setCookieHeader
      : setCookieHeader
        ? [setCookieHeader]
        : [];

    for (const raw of cookies) {
      const [pair] = raw.split(';');
      const [name, ...valueParts] = pair.split('=');
      if (name === cookieName) {
        return valueParts.join('=');
      }
    }
    return undefined;
  }

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://user:pass@localhost:5432/inventory_test';
    process.env.JWT_ACCESS_SECRET = accessSecret;
    process.env.JWT_REFRESH_SECRET = refreshSecret;
    process.env.LOGIN_RATE_LIMIT_MAX = '100';

    const now = new Date();
    const [adminHash, managerHash, staffHash] = await Promise.all([
      hashPassword('AdminPass123!'),
      hashPassword('ManagerPass123!'),
      hashPassword('StaffPass123!'),
    ]);

    adminUser = {
      id: randomUUID(),
      name: 'System Admin',
      email: 'admin@inventory.local',
      passwordHash: adminHash,
      role: 'admin',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    managerUser = {
      id: randomUUID(),
      name: 'Warehouse Manager',
      email: 'manager@inventory.local',
      passwordHash: managerHash,
      role: 'manager',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    staffUser = {
      id: randomUUID(),
      name: 'Floor Staff',
      email: 'staff@inventory.local',
      passwordHash: staffHash,
      role: 'staff',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };

    usersStore.set(adminUser.id, adminUser);
    usersStore.set(managerUser.id, managerUser);
    usersStore.set(staffUser.id, staffUser);

    // Lightweight DbService double used by JwtAuthGuard to resolve live user status/role
    const mockDbService = {
      checkConnection: jest.fn().mockResolvedValue(true),
      onModuleDestroy: jest.fn().mockResolvedValue(undefined),
      db: {
        select: () => ({
          from: () => ({
            where: (expr: { queryChunks?: Array<{ value?: unknown }> }) => ({
              limit: async () => {
                const chunks = expr?.queryChunks ?? [];
                const paramChunk = chunks.find(
                  (c) =>
                    typeof c === 'object' &&
                    c !== null &&
                    'value' in c &&
                    typeof c.value === 'string',
                );
                const userId = paramChunk?.value as string | undefined;
                const found = userId ? usersStore.get(userId) : undefined;
                return found ? [toSafeUser(found)] : [];
              },
            }),
          }),
        }),
      },
    };

    const mockAuditService = {
      log: jest.fn(async (input: CreateAuditLogInput) => {
        const actor = input.userId ? usersStore.get(input.userId) : undefined;
        const item: AuditLogItem = {
          id: randomUUID(),
          userId: input.userId ?? null,
          userName: actor?.name ?? null,
          userEmail: actor?.email ?? null,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId ?? null,
          before: input.before ?? null,
          after: input.after ?? null,
          ip: input.ip ?? null,
          createdAt: new Date(),
        };
        auditStore.unshift(item);
        return { id: item.id, createdAt: item.createdAt };
      }),
      findAll: jest.fn(
        async (query: {
          page?: number;
          limit?: number;
          userId?: string;
          entityType?: string;
          entityId?: string;
          action?: string;
        }) => {
          const filtered = auditStore.filter((item) => {
            if (query.userId && item.userId !== query.userId) return false;
            if (query.entityType && item.entityType !== query.entityType)
              return false;
            if (query.entityId && item.entityId !== query.entityId)
              return false;
            if (query.action && item.action !== query.action) return false;
            return true;
          });
          const page = query.page ?? 1;
          const limit = query.limit ?? 20;
          const start = (page - 1) * limit;
          return {
            data: filtered.slice(start, start + limit),
            meta: { page, limit, total: filtered.length },
          };
        },
      ),
    };

    const mockAuthService = {
      login: jest.fn(
        async (dto: { email: string; password: string }, ip: string | null) => {
          const { verifyPassword } = await import(
            '../src/common/auth/password.util'
          );
          const { UnauthorizedException } = await import('@nestjs/common');
          const found = [...usersStore.values()].find(
            (u) => u.email.toLowerCase() === dto.email.trim().toLowerCase(),
          );
          if (!found || !(await verifyPassword(found.passwordHash, dto.password))) {
            throw new UnauthorizedException({
              code: 'INVALID_CREDENTIALS',
              message: 'Invalid email or password.',
              details: null,
            });
          }
          if (!found.isActive) {
            throw new UnauthorizedException({
              code: 'ACCOUNT_DEACTIVATED',
              message: 'Your account has been deactivated.',
              details: null,
            });
          }
          const access = signJwt(
            { sub: found.id, role: found.role, type: 'access' },
            accessSecret,
            900,
          );
          const refresh = signJwt(
            { sub: found.id, role: found.role, type: 'refresh' },
            refreshSecret,
            604800,
          );
          const tokenHash = hashToken(refresh.token);
          refreshStore.set(tokenHash, {
            id: randomUUID(),
            userId: found.id,
            tokenHash,
            expiresAt: refresh.expiresAt,
            revokedAt: null,
          });
          await mockAuditService.log({
            userId: found.id,
            action: 'auth.login',
            entityType: 'user',
            entityId: found.id,
            after: { email: found.email, role: found.role },
            ip,
          });
          return {
            user: toSafeUser(found),
            accessToken: access.token,
            refreshToken: refresh.token,
            accessMaxAgeMs: access.maxAgeMs,
            refreshMaxAgeMs: refresh.maxAgeMs,
          };
        },
      ),
      refresh: jest.fn(async (rawRefreshToken: string | undefined) => {
        const { UnauthorizedException } = await import('@nestjs/common');
        if (!rawRefreshToken) {
          throw new UnauthorizedException({
            code: 'INVALID_REFRESH_TOKEN',
            message: 'Refresh token is missing.',
            details: null,
          });
        }
        const payload = verifyJwt(rawRefreshToken, refreshSecret, 'refresh');
        if (!payload) {
          throw new UnauthorizedException({
            code: 'INVALID_REFRESH_TOKEN',
            message: 'Refresh token is invalid or expired.',
            details: null,
          });
        }
        const tokenHash = hashToken(rawRefreshToken);
        const stored = refreshStore.get(tokenHash);
        if (!stored) {
          throw new UnauthorizedException({
            code: 'INVALID_REFRESH_TOKEN',
            message: 'Refresh token is not recognized.',
            details: null,
          });
        }
        if (stored.revokedAt !== null) {
          for (const entry of refreshStore.values()) {
            if (entry.userId === stored.userId && entry.revokedAt === null) {
              entry.revokedAt = new Date();
            }
          }
          throw new UnauthorizedException({
            code: 'REFRESH_TOKEN_REUSED',
            message: 'Refresh token has already been used or revoked.',
            details: null,
          });
        }
        const user = usersStore.get(stored.userId);
        if (!user || !user.isActive) {
          throw new UnauthorizedException({
            code: 'ACCOUNT_DEACTIVATED',
            message: 'User account is inactive.',
            details: null,
          });
        }

        stored.revokedAt = new Date();
        const access = signJwt(
          { sub: user.id, role: user.role, type: 'access' },
          accessSecret,
          900,
        );
        const nextRefresh = signJwt(
          { sub: user.id, role: user.role, type: 'refresh' },
          refreshSecret,
          604800,
        );
        const nextHash = hashToken(nextRefresh.token);
        refreshStore.set(nextHash, {
          id: randomUUID(),
          userId: user.id,
          tokenHash: nextHash,
          expiresAt: nextRefresh.expiresAt,
          revokedAt: null,
        });

        return {
          user: toSafeUser(user),
          accessToken: access.token,
          refreshToken: nextRefresh.token,
          accessMaxAgeMs: access.maxAgeMs,
          refreshMaxAgeMs: nextRefresh.maxAgeMs,
        };
      }),
      logout: jest.fn(
        async (
          user: AuthenticatedUser,
          rawRefreshToken: string | undefined,
          ip: string | null,
        ) => {
          if (rawRefreshToken) {
            const stored = refreshStore.get(hashToken(rawRefreshToken));
            if (stored && stored.userId === user.id) {
              stored.revokedAt = new Date();
            }
          }
          await mockAuditService.log({
            userId: user.id,
            action: 'auth.logout',
            entityType: 'user',
            entityId: user.id,
            ip,
          });
          return { success: true as const };
        },
      ),
      setAuthCookies: (
        res: import('express').Response,
        session: {
          accessToken: string;
          refreshToken: string;
          accessMaxAgeMs: number;
          refreshMaxAgeMs: number;
        },
      ) => {
        res.cookie('access_token', session.accessToken, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/',
          maxAge: session.accessMaxAgeMs,
        });
        res.cookie('refresh_token', session.refreshToken, {
          httpOnly: true,
          sameSite: 'lax',
          path: '/api/v1/auth',
          maxAge: session.refreshMaxAgeMs,
        });
      },
      clearAuthCookies: (res: import('express').Response) => {
        res.clearCookie('access_token', { path: '/' });
        res.clearCookie('refresh_token', { path: '/api/v1/auth' });
      },
    };

    const mockUsersService = {
      findAll: jest.fn(async (query: { page?: number; limit?: number; role?: UserRole }) => {
        const list = [...usersStore.values()]
          .filter((u) => (!query.role ? true : u.role === query.role))
          .map(toSafeUser);
        const page = query.page ?? 1;
        const limit = query.limit ?? 20;
        return {
          data: list.slice((page - 1) * limit, page * limit),
          meta: { page, limit, total: list.length },
        };
      }),
      create: jest.fn(
        async (
          dto: { name: string; email: string; password: string; role: UserRole },
          actor: AuthenticatedUser,
          ip: string | null,
        ) => {
          const { ConflictException } = await import('@nestjs/common');
          const normalized = dto.email.trim().toLowerCase();
          if (
            [...usersStore.values()].some(
              (u) => u.email.toLowerCase() === normalized,
            )
          ) {
            throw new ConflictException({
              code: 'EMAIL_ALREADY_EXISTS',
              message: 'A user with this email already exists.',
              details: { email: normalized },
            });
          }
          const created: StoredUser = {
            id: randomUUID(),
            name: dto.name,
            email: normalized,
            passwordHash: await hashPassword(dto.password),
            role: dto.role,
            isActive: true,
            createdAt: new Date(),
            updatedAt: new Date(),
          };
          usersStore.set(created.id, created);
          const safe = toSafeUser(created);
          await mockAuditService.log({
            userId: actor.id,
            action: 'user.created',
            entityType: 'user',
            entityId: safe.id,
            before: null,
            after: {
              id: safe.id,
              name: safe.name,
              email: safe.email,
              role: safe.role,
              isActive: safe.isActive,
            },
            ip,
          });
          return safe;
        },
      ),
      update: jest.fn(
        async (
          id: string,
          dto: { name?: string; role?: UserRole; isActive?: boolean },
          actor: AuthenticatedUser,
          ip: string | null,
        ) => {
          const { BadRequestException, NotFoundException } = await import(
            '@nestjs/common'
          );
          if (id === actor.id && dto.isActive === false) {
            throw new BadRequestException({
              code: 'CANNOT_DEACTIVATE_SELF',
              message: 'You cannot deactivate your own account.',
              details: null,
            });
          }
          const existing = usersStore.get(id);
          if (!existing) {
            throw new NotFoundException({
              code: 'USER_NOT_FOUND',
              message: 'User not found.',
              details: { id },
            });
          }
          const before = {
            name: existing.name,
            email: existing.email,
            role: existing.role,
            isActive: existing.isActive,
          };
          if (dto.name !== undefined) existing.name = dto.name;
          if (dto.role !== undefined) existing.role = dto.role;
          if (dto.isActive !== undefined) existing.isActive = dto.isActive;
          existing.updatedAt = new Date();

          if (dto.isActive === false) {
            for (const rt of refreshStore.values()) {
              if (rt.userId === id && rt.revokedAt === null) {
                rt.revokedAt = new Date();
              }
            }
          }

          await mockAuditService.log({
            userId: actor.id,
            action:
              before.isActive && dto.isActive === false
                ? 'user.deactivated'
                : 'user.updated',
            entityType: 'user',
            entityId: id,
            before,
            after: {
              name: existing.name,
              email: existing.email,
              role: existing.role,
              isActive: existing.isActive,
            },
            ip,
          });
          return toSafeUser(existing);
        },
      ),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(AuditService)
      .useValue(mockAuditService)
      .overrideProvider(AuthService)
      .useValue(mockAuthService)
      .overrideProvider(UsersService)
      .useValue(mockUsersService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  async function loginAs(email: string, password: string) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const accessCookie = extractCookieValue(
      res.headers['set-cookie'],
      'access_token',
    );
    const refreshCookie = extractCookieValue(
      res.headers['set-cookie'],
      'refresh_token',
    );
    expect(accessCookie).toBeDefined();
    expect(refreshCookie).toBeDefined();
    return {
      res,
      cookieHeader: `access_token=${accessCookie}; refresh_token=${refreshCookie}`,
      accessCookie: accessCookie!,
      refreshCookie: refreshCookie!,
    };
  }

  it('rejects unauthenticated requests to protected endpoints with 401', async () => {
    const meRes = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .expect(401);
    expect(meRes.body.code).toBe('UNAUTHORIZED');

    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
    await request(app.getHttpServer()).get('/api/v1/audit-logs').expect(401);
  });

  it('rejects unknown fields on login DTO via global ValidationPipe', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin@inventory.local',
        password: 'AdminPass123!',
        role: 'admin',
      })
      .expect(400);

    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('enforces role boundaries across Admin, Manager, and Staff', async () => {
    const adminSession = await loginAs(adminUser.email, 'AdminPass123!');
    const managerSession = await loginAs(managerUser.email, 'ManagerPass123!');
    const staffSession = await loginAs(staffUser.email, 'StaffPass123!');

    // All three roles can access GET /auth/me
    const adminMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', adminSession.cookieHeader)
      .expect(200);
    expect(adminMe.body.user.role).toBe('admin');
    expect(adminMe.body.user.passwordHash).toBeUndefined();

    const managerMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', managerSession.cookieHeader)
      .expect(200);
    expect(managerMe.body.user.role).toBe('manager');

    const staffMe = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', staffSession.cookieHeader)
      .expect(200);
    expect(staffMe.body.user.role).toBe('staff');

    // Admin can access /users and /audit-logs
    const usersList = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', adminSession.cookieHeader)
      .expect(200);
    expect(usersList.body.meta.total).toBeGreaterThanOrEqual(3);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', adminSession.cookieHeader)
      .expect(200);

    // Manager gets 403 on Admin-only endpoints (/users and /audit-logs)
    const managerUsersRes = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', managerSession.cookieHeader)
      .expect(403);
    expect(managerUsersRes.body.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', managerSession.cookieHeader)
      .expect(403);

    // Staff gets 403 on Admin-only endpoints (/users and /audit-logs)
    const staffUsersRes = await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', staffSession.cookieHeader)
      .expect(403);
    expect(staffUsersRes.body.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Cookie', staffSession.cookieHeader)
      .send({
        name: 'Unauthorized',
        email: 'nope@inventory.local',
        password: 'Password123!',
        role: 'staff',
      })
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', staffSession.cookieHeader)
      .expect(403);
  });

  it('rotates refresh tokens, blocks replay, and revokes on logout', async () => {
    const session = await loginAs(managerUser.email, 'ManagerPass123!');

    // Refresh issues new rotated cookies
    const refreshed = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${session.refreshCookie}`)
      .expect(200);

    const newAccess = extractCookieValue(
      refreshed.headers['set-cookie'],
      'access_token',
    );
    const newRefresh = extractCookieValue(
      refreshed.headers['set-cookie'],
      'refresh_token',
    );
    expect(newAccess).toBeDefined();
    expect(newRefresh).toBeDefined();
    expect(newRefresh).not.toBe(session.refreshCookie);

    // Reusing the old refresh token is rejected and revokes active tokens
    const replayRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${session.refreshCookie}`)
      .expect(401);
    expect(replayRes.body.code).toBe('REFRESH_TOKEN_REUSED');

    // The previously issued rotated token is now revoked as well
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${newRefresh}`)
      .expect(401);

    // Fresh login + logout revokes the session refresh token
    const fresh = await loginAs(managerUser.email, 'ManagerPass123!');
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', fresh.cookieHeader)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${fresh.refreshCookie}`)
      .expect(401);
  });

  it('lets Admin create, update, deactivate a user, revokes sessions, and records immutable audit trail', async () => {
    const adminSession = await loginAs(adminUser.email, 'AdminPass123!');

    // Admin creates a new staff user
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Cookie', adminSession.cookieHeader)
      .send({
        name: 'Nadia Karim',
        email: 'nadia@inventory.local',
        password: 'NadiaPass123!',
        role: 'staff',
      })
      .expect(201);

    const createdId = createRes.body.id as string;
    expect(createRes.body.role).toBe('staff');
    expect(createRes.body.passwordHash).toBeUndefined();

    // Duplicate email rejected with 409
    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Cookie', adminSession.cookieHeader)
      .send({
        name: 'Duplicate Nadia',
        email: 'NADIA@inventory.local',
        password: 'NadiaPass123!',
        role: 'staff',
      })
      .expect(409);

    // New user logs in
    const nadiaSession = await loginAs('nadia@inventory.local', 'NadiaPass123!');

    // Admin promotes Nadia to manager
    const promoteRes = await request(app.getHttpServer())
      .patch(`/api/v1/users/${createdId}`)
      .set('Cookie', adminSession.cookieHeader)
      .send({ role: 'manager' })
      .expect(200);
    expect(promoteRes.body.role).toBe('manager');

    // Admin deactivates Nadia
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${createdId}`)
      .set('Cookie', adminSession.cookieHeader)
      .send({ isActive: false })
      .expect(200);

    // Deactivated user's existing access token & refresh token immediately fail
    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', nadiaSession.cookieHeader)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${nadiaSession.refreshCookie}`)
      .expect(401);

    // Admin cannot deactivate themselves
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${adminUser.id}`)
      .set('Cookie', adminSession.cookieHeader)
      .send({ isActive: false })
      .expect(400);

    // Audit log contains before/after entries for Nadia and has no write endpoints
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?entityType=user&entityId=${createdId}`)
      .set('Cookie', adminSession.cookieHeader)
      .expect(200);

    const actions = (auditRes.body.data as AuditLogItem[]).map((a) => a.action);
    expect(actions).toContain('user.created');
    expect(actions).toContain('user.updated');
    expect(actions).toContain('user.deactivated');

    // Nobody can edit or delete audit logs
    await request(app.getHttpServer())
      .delete(`/api/v1/audit-logs/${auditRes.body.data[0].id}`)
      .set('Cookie', adminSession.cookieHeader)
      .expect(404);
  });
});
