import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import type { AuthenticatedUser } from '../src/common/auth/auth.types';
import { signJwt } from '../src/common/auth/token.util';
import { DbService } from '../src/db/db.service';
import { ReportsService } from '../src/reports/reports.service';

describe('Phase 7: Reports RBAC & CSV HTTP (e2e)', () => {
  let app: INestApplication;
  const accessSecret = 'test-access-secret-minimum-32-characters-long';
  const usersStore = new Map<string, AuthenticatedUser>();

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

    const realReportsService = new ReportsService(
      mockDbService as unknown as DbService,
    );

    const mockReportsService = {
      getLowStock: jest.fn(async (actor: AuthenticatedUser) => ({
        data: [
          {
            productId: randomUUID(),
            sku: 'SKU-LOW',
            name: 'Low Item',
            categoryId: randomUUID(),
            categoryName: 'General',
            unit: 'piece',
            quantityOnHand: 2,
            minStockLevel: 5,
            deficit: 3,
            status: 'low' as const,
            ...(actor.role === 'staff' ? {} : { averageCost: '100.0000' }),
          },
        ],
        meta: { total: 1, outOfStockCount: 0, lowStockCount: 1 },
      })),
      buildLowStockCsv: realReportsService.buildLowStockCsv.bind(
        realReportsService,
      ),
      getDashboard: jest.fn().mockResolvedValue({
        kpis: {
          totalProducts: 1,
          totalUnitsOnHand: 2,
          totalStockValue: '200.00',
          lowStockCount: 1,
          outOfStockCount: 0,
          openPurchaseOrdersCount: 0,
          salesLast30Days: {
            orderCount: 0,
            totalRevenue: '0.00',
            totalCost: '0.00',
            grossProfit: '0.00',
          },
          purchasesLast30Days: {
            orderCount: 0,
            totalOrderedCost: '0.00',
            totalReceivedCost: '0.00',
          },
        },
        lowStockItems: [],
        recentMovements: [],
      }),
      getStockValue: jest.fn().mockResolvedValue({
        data: [
          {
            productId: randomUUID(),
            sku: 'SKU-1',
            name: '=Malicious',
            categoryId: randomUUID(),
            categoryName: 'General',
            unit: 'piece',
            quantityOnHand: 10,
            minStockLevel: 2,
            averageCost: '50.0000',
            sellingPrice: '100.00',
            stockValue: '500.00',
            potentialRevenue: '1000.00',
          },
        ],
        summary: {
          productCount: 1,
          totalUnits: 10,
          totalStockValue: '500.00',
          totalPotentialRevenue: '1000.00',
        },
      }),
      buildStockValueCsv: realReportsService.buildStockValueCsv.bind(
        realReportsService,
      ),
      getSalesReport: jest.fn().mockResolvedValue({
        data: [],
        summary: {
          orderCount: 0,
          totalUnits: 0,
          totalRevenue: '0.00',
          totalCost: '0.00',
          grossProfit: '0.00',
        },
      }),
      buildSalesCsv: realReportsService.buildSalesCsv.bind(realReportsService),
      getPurchasesReport: jest.fn().mockResolvedValue({
        data: [],
        summary: {
          orderCount: 0,
          totalOrderedUnits: 0,
          totalReceivedUnits: 0,
          totalOrderedCost: '0.00',
          totalReceivedCost: '0.00',
        },
      }),
      buildPurchasesCsv: realReportsService.buildPurchasesCsv.bind(
        realReportsService,
      ),
    };

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DbService)
      .useValue(mockDbService)
      .overrideProvider(ReportsService)
      .useValue(mockReportsService)
      .compile();

    app = moduleFixture.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('allows Staff to read low-stock alerts without cost fields while blocking other report endpoints with 403', async () => {
    const lowStockRes = await request(app.getHttpServer())
      .get('/api/v1/reports/low-stock')
      .set('Cookie', staffCookie)
      .expect(200);
    expect(lowStockRes.body.meta.total).toBe(1);
    expect('averageCost' in lowStockRes.body.data[0]).toBe(false);

    const lowStockCsv = await request(app.getHttpServer())
      .get('/api/v1/reports/low-stock?format=csv')
      .set('Cookie', staffCookie)
      .expect(200);
    expect(lowStockCsv.headers['content-type']).toContain('text/csv');
    expect(lowStockCsv.text).not.toContain('Average Cost');

    await request(app.getHttpServer())
      .get('/api/v1/reports/dashboard')
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/stock-value')
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/sales')
      .set('Cookie', staffCookie)
      .expect(403);

    await request(app.getHttpServer())
      .get('/api/v1/reports/purchases')
      .set('Cookie', staffCookie)
      .expect(403);
  });

  it('allows Manager to fetch JSON and formula-escaped CSV reports and rejects invalid query params', async () => {
    const dashRes = await request(app.getHttpServer())
      .get('/api/v1/reports/dashboard')
      .set('Cookie', managerCookie)
      .expect(200);
    expect(dashRes.body.kpis.totalStockValue).toBe('200.00');

    const csvRes = await request(app.getHttpServer())
      .get('/api/v1/reports/stock-value?format=csv')
      .set('Cookie', managerCookie)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.headers['content-disposition']).toContain(
      'stock-value-report-',
    );
    expect(csvRes.text).toContain("'=Malicious");

    await request(app.getHttpServer())
      .get('/api/v1/reports/stock-value?format=xlsx')
      .set('Cookie', managerCookie)
      .expect(400);

    await request(app.getHttpServer())
      .get('/api/v1/reports/sales?from=not-a-date')
      .set('Cookie', managerCookie)
      .expect(400);
  });
});
