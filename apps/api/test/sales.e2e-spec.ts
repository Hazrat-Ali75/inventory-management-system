import { ForbiddenException, INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { signJwt } from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import { SalesService } from '../src/sales/sales.service';

describe('Phase 6: Sales Orders RBAC & Validation HTTP (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const usersStore = new Map<string, AuthenticatedUser>();

  const productId = randomUUID();
  const draftOrderId = randomUUID();
  const confirmedOrderId = randomUUID();

  let managerCookie: string;
  let staffCookie: string;

  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ??
      'postgresql://user:pass@localhost:5432/inventory_test';
    process.env.JWT_ACCESS_SECRET = accessSecret;

    const now = new Date();
    const manager: AuthenticatedUser = {
      id: randomUUID(),
      name: 'Manager User',
      email: 'manager@inventory.local',
      role: 'manager',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    const staff: AuthenticatedUser = {
      id: randomUUID(),
      name: 'Staff User',
      email: 'staff@inventory.local',
      role: 'staff',
      isActive: true,
      createdAt: now,
      updatedAt: now,
    };
    usersStore.set(manager.id, manager);
    usersStore.set(staff.id, staff);

    managerCookie = `access_token=${signJwt({ sub: manager.id, role: 'manager', type: 'access' }, accessSecret, 900).token}`;
    staffCookie = `access_token=${signJwt({ sub: staff.id, role: 'staff', type: 'access' }, accessSecret, 900).token}`;

    const mockDbService = {
      checkConnection: jest.fn().mockResolvedValue(true),
      onModuleDestroy: jest.fn().mockResolvedValue(undefined),
      db: {
        select: () => ({
          from: () => ({
            where: (expr: { queryChunks?: Array<{ value?: unknown }> }) => ({
              limit: async () => {
                const paramChunk = (expr?.queryChunks ?? []).find(
                  (c) =>
                    typeof c === 'object' &&
                    c !== null &&
                    'value' in c &&
                    typeof c.value === 'string',
                );
                const found = paramChunk?.value
                  ? usersStore.get(paramChunk.value as string)
                  : undefined;
                return found ? [found] : [];
              },
            }),
          }),
        }),
      },
    };

    const buildOrder = (
      id: string,
      status: 'draft' | 'confirmed' | 'cancelled',
      role: AuthenticatedUser['role'],
    ) => ({
      id,
      invoiceNumber: status === 'draft' ? null : 'INV-2026-000001',
      customerName: 'Acme Buyer',
      customerPhone: '01700000000',
      status,
      total: '500.00',
      createdBy: staff.id,
      createdByName: staff.name,
      confirmedAt: status === 'draft' ? null : now,
      cancelledAt: status === 'cancelled' ? now : null,
      createdAt: now,
      updatedAt: now,
      items: [
        {
          id: randomUUID(),
          productId,
          productSku: 'SKU-1',
          productName: 'Sample Item',
          productUnit: 'piece',
          productArchivedAt: null,
          quantity: 2,
          unitPrice: '250.00',
          lineTotal: '500.00',
          ...(role === 'staff' ? {} : { unitCost: '120.0000' }),
        },
      ],
    });

    const mockSalesService = {
      findAll: jest.fn().mockResolvedValue({
        data: [],
        meta: { page: 1, limit: 20, total: 0 },
      }),
      findOne: jest.fn(async (id: string, actor: AuthenticatedUser) =>
        buildOrder(
          id,
          id === confirmedOrderId ? 'confirmed' : 'draft',
          actor.role,
        ),
      ),
      create: jest.fn(async (_dto: unknown, actor: AuthenticatedUser) =>
        buildOrder(draftOrderId, 'draft', actor.role),
      ),
      update: jest.fn(async (id: string, _dto: unknown, actor: AuthenticatedUser) =>
        buildOrder(id, 'draft', actor.role),
      ),
      confirm: jest.fn(async (id: string, actor: AuthenticatedUser) =>
        buildOrder(id, 'confirmed', actor.role),
      ),
      cancel: jest.fn(async (id: string, actor: AuthenticatedUser) => {
        if (id === confirmedOrderId && actor.role === 'staff') {
          throw new ForbiddenException({
            code: 'FORBIDDEN',
            message: 'Only Admin and Manager can cancel a confirmed sales order.',
            details: null,
          });
        }
        return buildOrder(id, 'cancelled', actor.role);
      }),
      getInvoice: jest.fn(async (id: string) => ({
        salesOrderId: id,
        invoiceNumber: 'INV-2026-000001',
        status: 'confirmed',
        isVoid: false,
        customerName: 'Acme Buyer',
        customerPhone: '01700000000',
        createdByName: staff.name,
        confirmedAt: now,
        cancelledAt: null,
        currency: 'BDT',
        total: '500.00',
        items: [
          {
            id: randomUUID(),
            productId,
            productSku: 'SKU-1',
            productName: 'Sample Item',
            productUnit: 'piece',
            quantity: 2,
            unitPrice: '250.00',
            lineTotal: '500.00',
          },
        ],
      })),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(SalesService)
      .useValue(mockSalesService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows Staff to create, confirm, discard drafts, and read invoices without exposing unitCost', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({
        customerName: 'Acme Buyer',
        items: [{ productId, quantity: 2 }],
      })
      .expect(201);
    expect('unitCost' in createRes.body.items[0]).toBe(false);

    const confirmRes = await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${draftOrderId}/confirm`)
      .set('Cookie', staffCookie)
      .expect(200);
    expect(confirmRes.body.invoiceNumber).toBe('INV-2026-000001');
    expect('unitCost' in confirmRes.body.items[0]).toBe(false);

    // Staff can cancel a draft
    await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${draftOrderId}/cancel`)
      .set('Cookie', staffCookie)
      .expect(200);

    // Staff can read printable invoice without cost fields
    const invRes = await request(app.getHttpServer())
      .get(`/api/v1/sales-orders/${confirmedOrderId}/invoice`)
      .set('Cookie', staffCookie)
      .expect(200);
    expect(invRes.body.invoiceNumber).toBe('INV-2026-000001');
    expect('unitCost' in invRes.body.items[0]).toBe(false);
  });

  it('rejects Staff cancelling a confirmed sale with 403 while allowing Manager', async () => {
    const staffCancel = await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${confirmedOrderId}/cancel`)
      .set('Cookie', staffCookie)
      .expect(403);
    expect(staffCancel.body.code).toBe('FORBIDDEN');

    const mgrCancel = await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${confirmedOrderId}/cancel`)
      .set('Cookie', managerCookie)
      .expect(200);
    expect(mgrCancel.body.status).toBe('cancelled');
    expect(mgrCancel.body.items[0].unitCost).toBe('120.0000');
  });

  it('validates DTO rules and rejects invalid payloads or unknown fields', async () => {
    // Missing customerName
    await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({ items: [{ productId, quantity: 1 }] })
      .expect(400);

    // Empty items
    await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({ customerName: 'Buyer', items: [] })
      .expect(400);

    // Non-positive quantity
    await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({
        customerName: 'Buyer',
        items: [{ productId, quantity: 0 }],
      })
      .expect(400);

    // Negative unit price
    await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({
        customerName: 'Buyer',
        items: [{ productId, quantity: 1, unitPrice: -10 }],
      })
      .expect(400);

    // Unknown field
    await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staffCookie)
      .send({
        customerName: 'Buyer',
        items: [{ productId, quantity: 1 }],
        discount: 50,
      })
      .expect(400);
  });
});
