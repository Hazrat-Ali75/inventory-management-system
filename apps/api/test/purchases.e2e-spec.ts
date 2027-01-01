import { BadRequestException, INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { signJwt } from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import type { ReceivePurchaseOrderDto } from '../src/purchases/dto/receive-purchase-order.dto';
import { PurchasesService } from '../src/purchases/purchases.service';

describe('Phase 5: Purchase Orders RBAC & Validation HTTP (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const usersStore = new Map<string, AuthenticatedUser>();

  const supplierId = randomUUID();
  const productId = randomUUID();
  const orderId = randomUUID();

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

    const buildSampleOrder = (role: AuthenticatedUser['role']) => ({
      id: orderId,
      number: 'PO-2026-000001',
      supplierId,
      supplierName: 'Acme Supplier',
      supplierContactPerson: null,
      supplierPhone: null,
      supplierEmail: null,
      status: 'ordered' as const,
      createdBy: manager.id,
      createdByName: manager.name,
      orderedAt: now,
      createdAt: now,
      updatedAt: now,
      ...(role === 'staff' ? {} : { totalCost: '500.00' }),
      items: [
        {
          id: randomUUID(),
          productId,
          productSku: 'SKU-1',
          productName: 'Sample Item',
          productUnit: 'piece',
          productArchivedAt: null,
          quantity: 10,
          receivedQuantity: 0,
          remainingQuantity: 10,
          ...(role === 'staff'
            ? {}
            : { unitCost: '50.0000', lineTotal: '500.00' }),
        },
      ],
      receipts: [],
    });

    const mockPurchasesService = {
      findAll: jest.fn(async (_q: unknown, actor: AuthenticatedUser) => ({
        data: [
          {
            id: orderId,
            number: 'PO-2026-000001',
            supplierId,
            supplierName: 'Acme Supplier',
            status: 'ordered',
            createdBy: manager.id,
            createdByName: manager.name,
            orderedAt: now,
            createdAt: now,
            updatedAt: now,
            itemCount: 1,
            totalQuantity: 10,
            receivedQuantity: 0,
            ...(actor.role === 'staff' ? {} : { totalCost: '500.00' }),
          },
        ],
        meta: { page: 1, limit: 20, total: 1 },
      })),
      findOne: jest.fn(async (_id: string, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      create: jest.fn(async (_dto: unknown, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      update: jest.fn(async (_id: string, _dto: unknown, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      order: jest.fn(async (_id: string, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      cancel: jest.fn(async (_id: string, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      close: jest.fn(async (_id: string, actor: AuthenticatedUser) =>
        buildSampleOrder(actor.role),
      ),
      receive: jest.fn(
        async (
          id: string,
          dto: ReceivePurchaseOrderDto,
          headerKey: string | undefined,
          actor: AuthenticatedUser,
        ) => {
          const key = dto.idempotencyKey?.trim() || headerKey?.trim();
          if (!key) {
            throw new BadRequestException({
              code: 'MISSING_IDEMPOTENCY_KEY',
              message: 'Idempotency key is required.',
              details: null,
            });
          }
          return {
            order: buildSampleOrder(actor.role),
            receipt: {
              id: randomUUID(),
              purchaseOrderId: id,
              idempotencyKey: key,
              receivedBy: actor.id,
              receivedByName: actor.name,
              createdAt: now,
            },
            idempotentReplay: false,
          };
        },
      ),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(PurchasesService)
      .useValue(mockPurchasesService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('blocks Staff from creating, editing, sending, cancelling, or closing purchase orders with 403', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', staffCookie)
      .send({
        supplierId,
        items: [{ productId, quantity: 5, unitCost: 100 }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .patch(`/api/v1/purchase-orders/${orderId}`)
      .set('Cookie', staffCookie)
      .send({ supplierId })
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${orderId}/order`)
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${orderId}/cancel`)
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${orderId}/close`)
      .set('Cookie', staffCookie)
      .expect(403);
  });

  it('allows Staff to read open purchase orders and receive goods without exposing costs', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/api/v1/purchase-orders')
      .set('Cookie', staffCookie)
      .expect(200);
    expect(listRes.body.data).toHaveLength(1);
    expect('totalCost' in listRes.body.data[0]).toBe(false);

    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/purchase-orders/${orderId}`)
      .set('Cookie', staffCookie)
      .expect(200);
    expect('totalCost' in detailRes.body).toBe(false);
    expect('unitCost' in detailRes.body.items[0]).toBe(false);

    const recvRes = await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${orderId}/receive`)
      .set('Cookie', staffCookie)
      .set('Idempotency-Key', 'staff-recv-001')
      .send({ items: [{ productId, quantity: 4 }] })
      .expect(200);
    expect(recvRes.body.receipt.idempotencyKey).toBe('staff-recv-001');
    expect('totalCost' in recvRes.body.order).toBe(false);
    expect('unitCost' in recvRes.body.order.items[0]).toBe(false);
  });

  it('validates DTO rules and rejects unknown properties or missing idempotency key', async () => {
    // Empty items rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', managerCookie)
      .send({ supplierId, items: [] })
      .expect(400);

    // Negative unit cost rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', managerCookie)
      .send({
        supplierId,
        items: [{ productId, quantity: 2, unitCost: -5 }],
      })
      .expect(400);

    // Non-positive quantity rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', managerCookie)
      .send({
        supplierId,
        items: [{ productId, quantity: 0, unitCost: 10 }],
      })
      .expect(400);

    // Unknown field rejected
    await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', managerCookie)
      .send({
        supplierId,
        items: [{ productId, quantity: 2, unitCost: 10 }],
        unexpectedField: true,
      })
      .expect(400);

    // Receive without idempotency key rejected
    const missingKey = await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${orderId}/receive`)
      .set('Cookie', managerCookie)
      .send({ items: [{ productId, quantity: 2 }] })
      .expect(400);
    expect(missingKey.body.code).toBe('MISSING_IDEMPOTENCY_KEY');
  });
});
