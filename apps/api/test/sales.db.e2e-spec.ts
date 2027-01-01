import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/auth/password.util';
import { DbService } from '../src/db/db.service';
import {
  auditLogs,
  categories,
  invoiceCounters,
  products,
  stockMovements,
  users,
} from '../src/db/schema';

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

describe('Phase 6: Real PostgreSQL Sales Orders, Atomic Rollback, Concurrency & Invoices (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';
  const managerEmail = `p6-manager-${runId}@test.local`;
  const staffEmail = `p6-staff-${runId}@test.local`;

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

    const passwordHash = await hashPassword(password);
    const insertedUsers = await dbService.db
      .insert(users)
      .values([
        {
          name: 'P6 Manager',
          email: managerEmail,
          passwordHash,
          role: 'manager',
          isActive: true,
        },
        {
          name: 'P6 Staff',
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
      .values({ name: `P6-Sales-${runId}` })
      .returning({ id: categories.id });
    createdCategoryIds.push(cat.id);
  }, 30_000);

  afterAll(async () => {
    if (dbService) {
      const now = new Date();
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

  async function getCurrentInvoiceCounter(): Promise<number> {
    const year = new Date().getUTCFullYear();
    const [row] = await dbService.db
      .select({ lastNumber: invoiceCounters.lastNumber })
      .from(invoiceCounters)
      .where(eq(invoiceCounters.year, year))
      .limit(1);
    return row?.lastNumber ?? 0;
  }

  it('rolls back completely when one of three lines lacks stock, prevents overselling under concurrent confirms, enforces void/no-reuse invoices, reverses stock once on double-cancel, and reconciles ledger', async () => {
    const manager = await loginAs(managerEmail);
    const staff = await loginAs(staffEmail);

    // Create 4 products (3 active + 1 archived)
    const createProd = async (suffix: string, sellingPrice: number) => {
      const res = await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P6-${suffix}-${runId}`,
          name: `P6 Item ${suffix} ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice,
          minStockLevel: 2,
        })
        .expect(201);
      createdProductIds.push(res.body.id);
      return res.body;
    };

    const prodA = await createProd('A', 300);
    const prodB = await createProd('B', 450);
    const prodC = await createProd('C', 200);
    const prodArchived = await createProd('ARC', 100);

    await request(app.getHttpServer())
      .post(`/api/v1/products/${prodArchived.id}/archive`)
      .set('Cookie', manager.cookie)
      .expect(200);

    // Seed opening stock: A=10 @ cost 100, B=10 @ cost 200, C=1 @ cost 80
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_in',
        quantity: 10,
        unitCost: 100,
        reason: 'Opening balance A',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodB.id,
        type: 'manual_in',
        quantity: 10,
        unitCost: 200,
        reason: 'Opening balance B',
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodC.id,
        type: 'manual_in',
        quantity: 1,
        unitCost: 80,
        reason: 'Opening balance C',
      })
      .expect(201);

    // 1. Archived product cannot be added to a sales order
    const archivedErr = await request(app.getHttpServer())
      .post('/api/v1/sales-orders')
      .set('Cookie', staff.cookie)
      .send({
        customerName: 'Blocked Customer',
        items: [{ productId: prodArchived.id, quantity: 1 }],
      })
      .expect(409);
    expect(archivedErr.body.code).toBe('PRODUCT_ARCHIVED');

    // 2. PHASE 6 "DONE WHEN": Draft order with 3 lines where line 3 (prodC) lacks stock (wants 2, only 1 available)
    const shortOrder = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', staff.cookie)
        .send({
          customerName: 'Three-Line Buyer',
          customerPhone: '01722222222',
          items: [
            { productId: prodA.id, quantity: 3 }, // defaults to sellingPrice 300
            { productId: prodB.id, quantity: 4, unitPrice: 400 },
            { productId: prodC.id, quantity: 2 }, // SHORT! only 1 available
          ],
        })
        .expect(201)
    ).body;

    expect(shortOrder.status).toBe('draft');
    expect(shortOrder.invoiceNumber).toBeNull();
    expect(shortOrder.total).toBe('2900.00'); // 3*300 + 4*400 + 2*200
    expect('unitCost' in shortOrder.items[0]).toBe(false);

    // Draft has no invoice yet -> 409
    await request(app.getHttpServer())
      .get(`/api/v1/sales-orders/${shortOrder.id}/invoice`)
      .set('Cookie', staff.cookie)
      .expect(409);

    const counterBeforeShort = await getCurrentInvoiceCounter();

    // Confirm fails with 409 INSUFFICIENT_STOCK and changes NOTHING
    const shortConfirmErr = await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${shortOrder.id}/confirm`)
      .set('Cookie', staff.cookie)
      .expect(409);
    expect(shortConfirmErr.body.code).toBe('INSUFFICIENT_STOCK');

    // Verify NOTHING changed: quantities, status, invoice counter, movements
    const afterShortProds = await dbService.db
      .select({ id: products.id, quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(inArray(products.id, [prodA.id, prodB.id, prodC.id]));
    const qtyMap = new Map(afterShortProds.map((p) => [p.id, p.quantityOnHand]));
    expect(qtyMap.get(prodA.id)).toBe(10);
    expect(qtyMap.get(prodB.id)).toBe(10);
    expect(qtyMap.get(prodC.id)).toBe(1);
    expect(await getCurrentInvoiceCounter()).toBe(counterBeforeShort);

    const stillDraft = (
      await request(app.getHttpServer())
        .get(`/api/v1/sales-orders/${shortOrder.id}`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(stillDraft.status).toBe('draft');
    expect(stillDraft.invoiceNumber).toBeNull();

    // 3. Edit draft to fix prodC quantity to 1, then confirm as Staff
    const fixedDraft = (
      await request(app.getHttpServer())
        .patch(`/api/v1/sales-orders/${shortOrder.id}`)
        .set('Cookie', staff.cookie)
        .send({
          items: [
            { productId: prodA.id, quantity: 3 },
            { productId: prodB.id, quantity: 4, unitPrice: 400 },
            { productId: prodC.id, quantity: 1 },
          ],
        })
        .expect(200)
    ).body;
    expect(fixedDraft.total).toBe('2700.00');

    const confirmedOrder = (
      await request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${shortOrder.id}/confirm`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(confirmedOrder.status).toBe('confirmed');
    expect(confirmedOrder.invoiceNumber).toMatch(/^INV-\d{4}-\d{6}$/);
    expect(confirmedOrder.confirmedAt).toBeTruthy();
    expect('unitCost' in confirmedOrder.items[0]).toBe(false);

    // Manager sees snapshotted unitCost on confirmed order lines
    const mgrDetail = (
      await request(app.getHttpServer())
        .get(`/api/v1/sales-orders/${shortOrder.id}`)
        .set('Cookie', manager.cookie)
        .expect(200)
    ).body;
    const itemA = mgrDetail.items.find(
      (i: { productId: string }) => i.productId === prodA.id,
    );
    expect(itemA.unitCost).toBe('100.0000');

    // Printable invoice endpoint returns non-void invoice without internal cost
    const invoice1 = (
      await request(app.getHttpServer())
        .get(`/api/v1/sales-orders/${shortOrder.id}/invoice`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(invoice1.invoiceNumber).toBe(confirmedOrder.invoiceNumber);
    expect(invoice1.isVoid).toBe(false);
    expect(invoice1.total).toBe('2700.00');
    expect('unitCost' in invoice1.items[0]).toBe(false);

    // 4. CONCURRENCY TEST: Two simultaneous confirms for the LAST unit of prodC
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodC.id,
        type: 'manual_in',
        quantity: 1,
        unitCost: 90,
        reason: 'Single unit restock for race test',
      })
      .expect(201);

    const raceOrder1 = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', staff.cookie)
        .send({
          customerName: 'Race Buyer 1',
          items: [{ productId: prodC.id, quantity: 1 }],
        })
        .expect(201)
    ).body;

    const raceOrder2 = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', manager.cookie)
        .send({
          customerName: 'Race Buyer 2',
          items: [{ productId: prodC.id, quantity: 1 }],
        })
        .expect(201)
    ).body;

    const [raceRes1, raceRes2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${raceOrder1.id}/confirm`)
        .set('Cookie', staff.cookie),
      request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${raceOrder2.id}/confirm`)
        .set('Cookie', manager.cookie),
    ]);

    const raceStatuses = [raceRes1.status, raceRes2.status].sort((a, b) => a - b);
    expect(raceStatuses).toEqual([200, 409]);

    const [prodCAfterRace] = await dbService.db
      .select({ quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(eq(products.id, prodC.id));
    expect(prodCAfterRace.quantityOnHand).toBe(0);

    // 5. Staff CANNOT cancel a confirmed sale -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${shortOrder.id}/cancel`)
      .set('Cookie', staff.cookie)
      .expect(403);

    // 6. CANCEL A CONFIRMED SALE TWICE SIMULTANEOUSLY: stock returns ONCE & invoice marked VOID
    // First change prodA's average cost via a restock (+7 @ 200 -> avg becomes (7*100+7*200)/14 = 150)
    // so we can verify cancellation returns 3 units at stored line cost (100.0000):
    // (14*150 + 3*100)/17 = 2400/17 = 141.1765
    await request(app.getHttpServer())
      .post('/api/v1/stock-movements')
      .set('Cookie', manager.cookie)
      .send({
        productId: prodA.id,
        type: 'manual_in',
        quantity: 7,
        unitCost: 200,
        reason: 'Higher cost restock before sale reversal',
      })
      .expect(201);

    const [cancel1, cancel2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${shortOrder.id}/cancel`)
        .set('Cookie', manager.cookie),
      request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${shortOrder.id}/cancel`)
        .set('Cookie', manager.cookie),
    ]);

    const cancelStatuses = [cancel1.status, cancel2.status].sort((a, b) => a - b);
    expect(cancelStatuses).toEqual([200, 409]);

    const [prodAAfterCancel] = await dbService.db
      .select({
        quantityOnHand: products.quantityOnHand,
        averageCost: products.averageCost,
      })
      .from(products)
      .where(eq(products.id, prodA.id));
    // 10 - 3 + 7 + 3 = 17 (returned ONCE, not 20!)
    expect(prodAAfterCancel.quantityOnHand).toBe(17);
    expect(prodAAfterCancel.averageCost).toBe('141.1765');

    // Cancelled invoice is marked VOID and keeps its invoice number
    const voidInvoice = (
      await request(app.getHttpServer())
        .get(`/api/v1/sales-orders/${shortOrder.id}/invoice`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(voidInvoice.invoiceNumber).toBe(confirmedOrder.invoiceNumber);
    expect(voidInvoice.isVoid).toBe(true);
    expect(voidInvoice.status).toBe('cancelled');

    // Next confirmed order gets a brand-new invoice number (cancelled number is never reused)
    const nextOrder = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', staff.cookie)
        .send({
          customerName: 'Next Invoice Buyer',
          items: [{ productId: prodA.id, quantity: 1 }],
        })
        .expect(201)
    ).body;
    const nextConfirmed = (
      await request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${nextOrder.id}/confirm`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(nextConfirmed.invoiceNumber).not.toBe(confirmedOrder.invoiceNumber);
    expect(nextConfirmed.invoiceNumber > confirmedOrder.invoiceNumber).toBe(
      true,
    );

    // 7. Staff CAN discard a draft sales order (no stock change, no invoice)
    const draftToDiscard = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', staff.cookie)
        .send({
          customerName: 'Abandoned Draft',
          items: [{ productId: prodA.id, quantity: 2 }],
        })
        .expect(201)
    ).body;
    const discarded = (
      await request(app.getHttpServer())
        .post(`/api/v1/sales-orders/${draftToDiscard.id}/cancel`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(discarded.status).toBe('cancelled');
    expect(discarded.invoiceNumber).toBeNull();

    // 8. LEDGER RECONCILIATION for all products
    for (const pid of [prodA.id, prodB.id, prodC.id]) {
      const [pRow] = await dbService.db
        .select({ quantityOnHand: products.quantityOnHand })
        .from(products)
        .where(eq(products.id, pid));
      const [sRow] = await dbService.db
        .select({
          ledgerSum: sql<number>`coalesce(sum(${stockMovements.quantity}), 0)::int`,
        })
        .from(stockMovements)
        .where(eq(stockMovements.productId, pid));
      expect(sRow.ledgerSum).toBe(pRow.quantityOnHand);
    }

    // 9. AUDIT LOGS recorded for full sales order lifecycle
    const orderAudit = await dbService.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, 'sales_order'),
          eq(auditLogs.entityId, shortOrder.id),
        ),
      );
    const actions = orderAudit.map((row) => row.action);
    expect(actions).toContain('sales_order.created');
    expect(actions).toContain('sales_order.updated');
    expect(actions).toContain('sales_order.confirmed');
    expect(actions).toContain('sales_order.cancelled');
  }, 60_000);
});
