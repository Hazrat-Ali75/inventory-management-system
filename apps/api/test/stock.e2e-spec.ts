import {
  BadRequestException,
  ForbiddenException,
  INestApplication,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { signJwt } from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import type { CreateStockMovementDto } from '../src/stock/dto/create-stock-movement.dto';
import { StockService } from '../src/stock/stock.service';

describe('Phase 4: Stock Movements RBAC & Validation HTTP (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const usersStore = new Map<string, AuthenticatedUser>();
  const productId = randomUUID();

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

    const mockStockService = {
      findAll: jest.fn().mockResolvedValue({
        data: [],
        meta: { page: 1, limit: 20, total: 0 },
      }),
      createManualMovement: jest.fn(
        async (dto: CreateStockMovementDto, actor: AuthenticatedUser) => {
          if (dto.type === 'adjustment' && actor.role === 'staff') {
            throw new ForbiddenException({
              code: 'FORBIDDEN',
              message: 'Only Admin and Manager can record stock adjustments.',
              details: null,
            });
          }
          if (dto.unitCost !== undefined && actor.role === 'staff') {
            throw new ForbiddenException({
              code: 'FORBIDDEN',
              message: 'Only Admin and Manager can specify unit cost.',
              details: null,
            });
          }
          if (
            (dto.type === 'manual_in' || dto.type === 'manual_out') &&
            dto.quantity <= 0
          ) {
            throw new BadRequestException({
              code: 'INVALID_QUANTITY',
              message: 'Quantity must be positive.',
              details: null,
            });
          }
          const delta =
            dto.type === 'manual_out' ? -dto.quantity : dto.quantity;
          return {
            movement: {
              id: randomUUID(),
              productId: dto.productId,
              type: dto.type,
              quantity: delta,
              quantityAfter: 10 + delta,
              referenceType: 'manual',
              referenceId: null,
              reason: dto.reason,
              userId: actor.id,
              createdAt: new Date(),
            },
            product:
              actor.role === 'staff'
                ? {
                    id: dto.productId,
                    sku: 'SKU-1',
                    name: 'Sample Item',
                    quantityOnHand: 10 + delta,
                  }
                : {
                    id: dto.productId,
                    sku: 'SKU-1',
                    name: 'Sample Item',
                    quantityOnHand: 10 + delta,
                    averageCost: '100.0000',
                  },
          };
        },
      ),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(StockService)
      .useValue(mockStockService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects Staff calling adjustment endpoint with 403', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', staffCookie)
      .send({
        productId,
        type: 'adjustment',
        quantity: -2,
        reason: 'Physical count mismatch',
      })
      .expect(403);

    expect(res.body.code).toBe('FORBIDDEN');
  });

  it('allows Staff manual_in and manual_out without exposing averageCost, and blocks unitCost', async () => {
    const inRes = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', staffCookie)
      .send({
        productId,
        type: 'manual_in',
        quantity: 5,
        reason: 'Found extra box',
      })
      .expect(201);

    expect(inRes.body.movement.quantity).toBe(5);
    expect('averageCost' in inRes.body.product).toBe(false);

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', staffCookie)
      .send({
        productId,
        type: 'manual_in',
        quantity: 5,
        unitCost: 120,
        reason: 'Staff attempting cost override',
      })
      .expect(403);
  });

  it('allows Manager to record signed adjustments and validates DTO constraints', async () => {
    const adjRes = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', managerCookie)
      .send({
        productId,
        type: 'adjustment',
        quantity: -3,
        reason: 'Cycle count deduction',
      })
      .expect(201);

    expect(adjRes.body.movement.quantity).toBe(-3);
    expect(adjRes.body.product.averageCost).toBe('100.0000');

    // Quantity 0 rejected
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', managerCookie)
      .send({
        productId,
        type: 'adjustment',
        quantity: 0,
        reason: 'Zero change',
      })
      .expect(400);

    // Internal system type ('sale') rejected on manual endpoint
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', managerCookie)
      .send({
        productId,
        type: 'sale',
        quantity: 1,
        reason: 'Cannot spoof sale movement',
      })
      .expect(400);

    // Missing reason rejected
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', managerCookie)
      .send({
        productId,
        type: 'manual_in',
        quantity: 2,
      })
      .expect(400);
  });
});
