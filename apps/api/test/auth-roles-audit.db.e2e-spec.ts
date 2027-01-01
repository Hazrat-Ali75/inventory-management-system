import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import { inArray } from 'drizzle-orm';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/auth/password.util';
import { DbService } from '../src/db/db.service';
import { auditLogs, refreshTokens, users } from '../src/db/schema';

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

describe('Phase 2: Real PostgreSQL Auth, Roles & Audit (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;
  const createdUserIds: string[] = [];
  const runId = randomUUID().slice(0, 8);

  const adminEmail = `p2-admin-${runId}@test.local`;
  const managerEmail = `p2-manager-${runId}@test.local`;
  const staffEmail = `p2-staff-${runId}@test.local`;
  const createdEmail = `p2-created-${runId}@test.local`;
  const password = 'TestPassword123!';

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.LOGIN_RATE_LIMIT_MAX = '200';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();

    dbService = app.get(DbService);
    const passwordHash = await hashPassword(password);

    const inserted = await dbService.db
      .insert(users)
      .values([
        {
          name: 'P2 Test Admin',
          email: adminEmail,
          passwordHash,
          role: 'admin',
          isActive: true,
        },
        {
          name: 'P2 Test Manager',
          email: managerEmail,
          passwordHash,
          role: 'manager',
          isActive: true,
        },
        {
          name: 'P2 Test Staff',
          email: staffEmail,
          passwordHash,
          role: 'staff',
          isActive: true,
        },
      ])
      .returning({ id: users.id });

    createdUserIds.push(...inserted.map((u) => u.id));
  }, 30_000);

  afterAll(async () => {
    if (dbService && createdUserIds.length > 0) {
      const now = new Date();
      await dbService.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(inArray(refreshTokens.userId, createdUserIds));
      await dbService.db
        .update(users)
        .set({ isActive: false, updatedAt: now })
        .where(inArray(users.id, createdUserIds));
    }
    if (app) {
      await app.close();
    }
  }, 30_000);

  async function loginAs(email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);

    const access = extractCookieValue(res.headers['set-cookie'], 'access_token');
    const refresh = extractCookieValue(res.headers['set-cookie'], 'refresh_token');
    expect(access).toBeDefined();
    expect(refresh).toBeDefined();

    return {
      user: res.body.user,
      access: access!,
      refresh: refresh!,
      cookies: `access_token=${access}; refresh_token=${refresh}`,
    };
  }

  it('persists auth sessions, enforces all 3 roles, rotates refresh tokens, revokes on deactivation, and records audit logs in PostgreSQL', async () => {
    const admin = await loginAs(adminEmail);
    const manager = await loginAs(managerEmail);
    const staff = await loginAs(staffEmail);

    // Role checks
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', admin.cookies)
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', manager.cookies)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/users')
      .set('Cookie', staff.cookies)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', manager.cookies)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/audit-logs')
      .set('Cookie', staff.cookies)
      .expect(403);

    // Admin creates user in DB transaction + audit log
    const createdRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Cookie', admin.cookies)
      .send({
        name: 'Created By DB Test',
        email: createdEmail,
        password,
        role: 'staff',
      })
      .expect(201);

    const createdUserId = createdRes.body.id as string;
    createdUserIds.push(createdUserId);

    // Created user logs in and refreshes token
    const createdSession = await loginAs(createdEmail);
    const refreshRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${createdSession.refresh}`)
      .expect(200);

    const rotatedRefresh = extractCookieValue(
      refreshRes.headers['set-cookie'],
      'refresh_token',
    );
    expect(rotatedRefresh).toBeDefined();
    expect(rotatedRefresh).not.toBe(createdSession.refresh);

    // Replay of old refresh token fails with 401
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${createdSession.refresh}`)
      .expect(401);

    // Fresh login then deactivation revokes tokens & blocks /auth/me immediately
    const activeSession = await loginAs(createdEmail);
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${createdUserId}`)
      .set('Cookie', admin.cookies)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Cookie', activeSession.cookies)
      .expect(401);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${activeSession.refresh}`)
      .expect(401);

    // Audit log persisted both user.created and user.deactivated with before/after snapshots
    const auditRes = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?entityType=user&entityId=${createdUserId}`)
      .set('Cookie', admin.cookies)
      .expect(200);

    const entries = auditRes.body.data as Array<{
      action: string;
      before: Record<string, unknown> | null;
      after: Record<string, unknown> | null;
    }>;
    const deactivated = entries.find((e) => e.action === 'user.deactivated');
    expect(deactivated).toBeDefined();
    expect(deactivated?.before?.isActive).toBe(true);
    expect(deactivated?.after?.isActive).toBe(false);

    // Database trigger enforces insert-only immutability on audit_logs
    await expect(
      dbService.db
        .delete(auditLogs)
        .where(inArray(auditLogs.entityId, [createdUserId])),
    ).rejects.toThrow(/insert-only/i);

    // Logout revokes session
    await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .set('Cookie', admin.cookies)
      .expect(200);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .set('Cookie', `refresh_token=${admin.refresh}`)
      .expect(401);
  }, 30_000);
});
