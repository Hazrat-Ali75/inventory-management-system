import { ConflictException, INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/auth/password.util';
import { DbService } from '../src/db/db.service';
import { categories, products, stockMovements, users } from '../src/db/schema';
import { StockService } from '../src/stock/stock.service';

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

describe('Phase 4: Real PostgreSQL Stock Ledger, Average Cost & Concurrency (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;
  let stockService: StockService;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';
  const managerEmail = `p4-manager-${runId}@test.local`;
  const staffEmail = `p4-staff-${runId}@test.local`;

  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdProductIds: string[] = [];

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
    stockService = app.get(StockService);

    const passwordHash = await hashPassword(password);
    const insertedUsers = await dbService.db
      .insert(users)
      .values([
        {
          name: 'P4 Manager',
          email: managerEmail,
          passwordHash,
          role: 'manager',
          isActive: true,
        },
        {
          name: 'P4 Staff',
          email: staffEmail,
          passwordHash,
          role: 'staff',
          isActive: true,
        },
      ])
      .returning({ id: users.id });
    createdUserIds.push(...insertedUsers.map((u) => u.id));

    const [cat] = await dbService.db
      .insert(categories)
      .values({ name: `P4-Stock-${runId}` })
      .returning({ id: categories.id });
    createdCategoryIds.push(cat.id);
  }, 30_000);

  afterAll(async () => {
    if (dbService) {
      const now = new Date();
      // stock_movements is insert-only and references products/users; archive ephemeral products & deactivate users.
      if (createdProductIds.length > 0) {
        await dbService.db
          .update(products)
          .set({ archivedAt: now, updatedAt: now })
          .where(inArray(products.id, createdProductIds));
      }
      if (createdUserIds.length > 0) {
        await dbService.db
          .update(users)
          .set({ isActive: false, updatedAt: now })
          .where(inArray(users.id, createdUserIds));
      }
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
    expect(access).toBeDefined();
    return { user: res.body.user, cookie: `access_token=${access}` };
  }

  it('prevents overselling under simultaneous stock-outs, computes weighted average cost, reconciles ledger sum, and rolls back failed batches', async () => {
    const manager = await loginAs(managerEmail);
    const staff = await loginAs(staffEmail);

    // Create 2 products (start at quantity 0)
    const prodA = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P4-A-${runId}`,
          name: `P4 Concurrency Item ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 300,
          minStockLevel: 2,
        })
        .expect(201)
    ).body;

    const prodB = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P4-B-${runId}`,
          name: `P4 Rollback Item ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 150,
          minStockLevel: 2,
        })
        .expect(201)
    ).body;
    createdProductIds.push(prodA.id, prodB.id);

    // 1. Opening balance stock-in (+10 @ 100.00) -> avg cost = 100.0000
    const openIn = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_in',
        quantity: 10,
        unitCost: 100,
        reason: 'Opening balance',
      })
      .expect(201);
    expect(openIn.body.product.quantityOnHand).toBe(10);
    expect(openIn.body.product.averageCost).toBe('100.0000');

    // 2. Second stock-in (+10 @ 140.00) -> weighted avg = (10*100 + 10*140)/20 = 120.0000
    const secondIn = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_in',
        quantity: 10,
        unitCost: 140,
        reason: 'Additional stock arrival',
      })
      .expect(201);
    expect(secondIn.body.product.quantityOnHand).toBe(20);
    expect(secondIn.body.product.averageCost).toBe('120.0000');

    // 3. Staff performs manual_out (-19) leaving 1 unit; averageCost omitted from response
    const staffOut = await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', staff.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_out',
        quantity: 19,
        reason: 'Dispatched samples',
      })
      .expect(201);
    expect(staffOut.body.product.quantityOnHand).toBe(1);
    expect('averageCost' in staffOut.body.product).toBe(false);

    // 4. Staff cannot perform adjustment -> 403
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', staff.cookie)
      .send({
        productId: prodA.id,
        type: 'adjustment',
        quantity: -1,
        reason: 'Unauthorized count adjustment',
      })
      .expect(403);

    // 5. CONCURRENCY TEST: Two simultaneous stock-outs for the last 1 unit
    const [r1, r2] = await Promise.all([
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Cookie', staff.cookie)
        .send({
          productId: prodA.id,
          type: 'manual_out',
          quantity: 1,
          reason: 'Concurrent stock-out A',
        }),
      request(app.getHttpServer())
        .post('/api/v1/stock-movements')
        .set('Cookie', manager.cookie)
        .send({
          productId: prodA.id,
          type: 'manual_out',
          quantity: 1,
          reason: 'Concurrent stock-out B',
        }),
    ]);

    const pairStatuses = [r1.status, r2.status].sort((a, b) => a - b);
    expect(pairStatuses).toEqual([201, 409]);

    const conflictResp = r1.status === 409 ? r1 : r2;
    expect(conflictResp.body.code).toBe('INSUFFICIENT_STOCK');

    // 6. HIGH-CONTENTION CONCURRENCY: Add 3 units, race 6 simultaneous stock-outs of 1 each
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_in',
        quantity: 3,
        reason: 'Restock before race',
      })
      .expect(201);

    const raceResults = await Promise.all(
      Array.from({ length: 6 }).map((_, idx) =>
        request(app.getHttpServer())
          .post('/api/v1/stock-movements')
          .set('Cookie', staff.cookie)
          .send({
            productId: prodA.id,
            type: 'manual_out',
            quantity: 1,
            reason: `Concurrent race #${idx + 1}`,
          }),
      ),
    );

    const succeeded = raceResults.filter((r) => r.status === 201).length;
    const rejected = raceResults.filter((r) => r.status === 409).length;
    expect(succeeded).toBe(3);
    expect(rejected).toBe(3);

    // 7. Signed adjustments (+5 then -2 -> quantity 3)
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'adjustment',
        quantity: 5,
        reason: 'Cycle count surplus',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'adjustment',
        quantity: -2,
        reason: 'Cycle count damaged items',
      })
      .expect(201);

    // 8. LEDGER RECONCILIATION: quantity_on_hand MUST equal SUM(stock_movements.quantity)
    const [prodRow] = await dbService.db
      .select({ quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(eq(products.id, prodA.id));

    const [sumRow] = await dbService.db
      .select({
        ledgerSum: sql<number>`coalesce(sum(${stockMovements.quantity}), 0)::int`,
      })
      .from(stockMovements)
      .where(eq(stockMovements.productId, prodA.id));

    expect(prodRow.quantityOnHand).toBe(3);
    expect(sumRow.ledgerSum).toBe(prodRow.quantityOnHand);

    // 9. Movement history API returns all movements for prodA
    const historyRes = await request(app.getHttpServer())
      .get(`/api/v1/stock-movements?productId=${prodA.id}&limit=50`)
      .set('Cookie', staff.cookie)
      .expect(200);
    expect(historyRes.body.meta.total).toBe(10); // 2 in + 1 out + 1 race + 1 in + 3 race + 2 adjustments

    // 10. Database trigger enforces insert-only on stock_movements
    await expect(
      dbService.db
        .delete(stockMovements)
        .where(eq(stockMovements.productId, prodA.id)),
    ).rejects.toThrow(/insert-only/i);

    // 11. Multi-line batch rollback: prodA has 3, prodB has 0 -> batch removing 1 from each rolls back completely
    await expect(
      dbService.db.transaction(async (tx) =>
        stockService.applyBatchMovementsInTx(tx, [
          {
            productId: prodA.id,
            type: 'sale',
            delta: -1,
            reason: 'Test batch line 1',
            userId: manager.user.id,
          },
          {
            productId: prodB.id,
            type: 'sale',
            delta: -1,
            reason: 'Test batch line 2 (short stock)',
            userId: manager.user.id,
          },
        ]),
      ),
    ).rejects.toThrow(ConflictException);

    // Verify prodA is still 3 (rolled back completely!)
    const [afterRollback] = await dbService.db
      .select({ quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(eq(products.id, prodA.id));
    expect(afterRollback.quantityOnHand).toBe(3);
  }, 60_000);
});
