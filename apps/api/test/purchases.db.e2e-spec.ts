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
  products,
  productSuppliers,
  stockMovements,
  suppliers,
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

describe('Phase 5: Real PostgreSQL Purchase Orders, Receiving & Idempotency (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';
  const managerEmail = `p5-manager-${runId}@test.local`;
  const staffEmail = `p5-staff-${runId}@test.local`;

  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdSupplierIds: string[] = [];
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
          name: 'P5 Manager',
          email: managerEmail,
          passwordHash,
          role: 'manager',
          isActive: true,
        },
        {
          name: 'P5 Staff',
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
      .values({ name: `P5-Purchases-${runId}` })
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
      if (createdSupplierIds.length > 0) {
        await dbService.db
          .update(suppliers)
          .set({ archivedAt: now, updatedAt: now })
          .where(inArray(suppliers.id, createdSupplierIds));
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

  it('supports draft, edit, send, partial/full receive with idempotent retries, over-receipt rejection, cancel, close, and ledger reconciliation', async () => {
    const manager = await loginAs(managerEmail);
    const staff = await loginAs(staffEmail);

    // Seed supplier + 3 products (1 archived)
    const supplier = (
      await request(app.getHttpServer())
        .post('/api/v1/suppliers')
        .set('Cookie', manager.cookie)
        .send({ name: `P5 Supplier ${runId}`, phone: '01711111111' })
        .expect(201)
    ).body;
    createdSupplierIds.push(supplier.id);

    const prodA = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P5-A-${runId}`,
          name: `P5 Item A ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 300,
          minStockLevel: 5,
        })
        .expect(201)
    ).body;

    const prodB = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P5-B-${runId}`,
          name: `P5 Item B ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'box',
          sellingPrice: 500,
          minStockLevel: 2,
        })
        .expect(201)
    ).body;

    const prodArchived = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', manager.cookie)
        .send({
          sku: `P5-ARC-${runId}`,
          name: `P5 Archived ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 100,
        })
        .expect(201)
    ).body;
    createdProductIds.push(prodA.id, prodB.id, prodArchived.id);

    await request(app.getHttpServer())
      .post(`/api/v1/products/${prodArchived.id}/archive`)
      .set('Cookie', manager.cookie)
      .expect(200);

    // 1. Archived product cannot be added to a purchase order
    const archivedErr = await request(app.getHttpServer())
      .post('/api/v1/purchase-orders')
      .set('Cookie', manager.cookie)
      .send({
        supplierId: supplier.id,
        items: [{ productId: prodArchived.id, quantity: 5, unitCost: 40 }],
      })
      .expect(409);
    expect(archivedErr.body.code).toBe('PRODUCT_ARCHIVED');

    // 2. Create draft PO1 with Product A
    const draftPo = (
      await request(app.getHttpServer())
        .post('/api/v1/purchase-orders')
        .set('Cookie', manager.cookie)
        .send({
          supplierId: supplier.id,
          items: [{ productId: prodA.id, quantity: 8, unitCost: 100 }],
        })
        .expect(201)
    ).body;
    expect(draftPo.status).toBe('draft');
    expect(draftPo.number).toMatch(/^PO-\d{4}-\d{6}$/);
    expect(draftPo.totalCost).toBe('800.00');

    // 3. Product on open PO cannot be archived
    const openArchiveErr = await request(app.getHttpServer())
      .post(`/api/v1/products/${prodA.id}/archive`)
      .set('Cookie', manager.cookie)
      .expect(409);
    expect(openArchiveErr.body.code).toBe('PRODUCT_ON_OPEN_PURCHASE_ORDER');

    // 4. Staff cannot view draft PO
    await request(app.getHttpServer())
      .get(`/api/v1/purchase-orders/${draftPo.id}`)
      .set('Cookie', staff.cookie)
      .expect(403);

    // 5. Edit draft PO1 -> update Product A to 10 @ 120 and add Product B 5 @ 200
    const editedPo = (
      await request(app.getHttpServer())
        .patch(`/api/v1/purchase-orders/${draftPo.id}`)
        .set('Cookie', manager.cookie)
        .send({
          items: [
            { productId: prodA.id, quantity: 10, unitCost: 120 },
            { productId: prodB.id, quantity: 5, unitCost: 200 },
          ],
        })
        .expect(200)
    ).body;
    expect(editedPo.totalCost).toBe('2200.00');
    expect(editedPo.items).toHaveLength(2);

    // 6. Send PO1 -> status becomes 'ordered'
    const orderedPo = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/order`)
        .set('Cookie', manager.cookie)
        .expect(200)
    ).body;
    expect(orderedPo.status).toBe('ordered');
    expect(orderedPo.orderedAt).toBeTruthy();

    // Editing an ordered PO is rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/purchase-orders/${draftPo.id}`)
      .set('Cookie', manager.cookie)
      .send({ supplierId: supplier.id })
      .expect(409);

    // 7. Staff reads open POs & PO1 detail -> NO cost fields present
    const staffList = (
      await request(app.getHttpServer())
        .get(`/api/v1/purchase-orders?q=${encodeURIComponent(orderedPo.number)}`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect(staffList.data).toHaveLength(1);
    expect(staffList.data[0].id).toBe(draftPo.id);
    expect('totalCost' in staffList.data[0]).toBe(false);

    const staffDetail = (
      await request(app.getHttpServer())
        .get(`/api/v1/purchase-orders/${draftPo.id}`)
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    expect('totalCost' in staffDetail).toBe(false);
    expect('unitCost' in staffDetail.items[0]).toBe(false);
    expect('lineTotal' in staffDetail.items[0]).toBe(false);

    // 8. PARTIAL RECEIVE (FR5): Staff receives 6 of 10 of Product A
    const key1 = `p5-key1-${runId}`;
    const partialRes = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
        .set('Cookie', staff.cookie)
        .set('Idempotency-Key', key1)
        .send({
          items: [{ productId: prodA.id, quantity: 6 }],
        })
        .expect(200)
    ).body;

    expect(partialRes.idempotentReplay).toBe(false);
    expect(partialRes.order.status).toBe('partly_received');
    expect('totalCost' in partialRes.order).toBe(false);
    const lineA = partialRes.order.items.find(
      (i: { productId: string }) => i.productId === prodA.id,
    );
    expect(lineA.receivedQuantity).toBe(6);
    expect(lineA.remainingQuantity).toBe(4);

    // Verify stock and weighted average cost updated
    const [prodAAfterFirst] = await dbService.db
      .select({
        quantityOnHand: products.quantityOnHand,
        averageCost: products.averageCost,
      })
      .from(products)
      .where(eq(products.id, prodA.id));
    expect(prodAAfterFirst.quantityOnHand).toBe(6);
    expect(prodAAfterFirst.averageCost).toBe('120.0000');

    // Verify supplier last_unit_cost was updated automatically
    const [linkRow] = await dbService.db
      .select({ lastUnitCost: productSuppliers.lastUnitCost })
      .from(productSuppliers)
      .where(
        and(
          eq(productSuppliers.productId, prodA.id),
          eq(productSuppliers.supplierId, supplier.id),
        ),
      );
    expect(linkRow?.lastUnitCost).toBe('120.0000');

    // 9. SEQUENTIAL IDEMPOTENT REPLAY: Sending key1 again adds ZERO stock
    const replayRes = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
        .set('Cookie', staff.cookie)
        .set('Idempotency-Key', key1)
        .send({
          items: [{ productId: prodA.id, quantity: 6 }],
        })
        .expect(200)
    ).body;
    expect(replayRes.idempotentReplay).toBe(true);
    expect(replayRes.receipt.id).toBe(partialRes.receipt.id);

    const [prodAAfterReplay] = await dbService.db
      .select({ quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(eq(products.id, prodA.id));
    expect(prodAAfterReplay.quantityOnHand).toBe(6);

    // 10. CONCURRENT DOUBLE-CLICK IDEMPOTENCY: Two simultaneous requests with key2 for remaining 4 of Product A
    const key2 = `p5-key2-${runId}`;
    const [c1, c2] = await Promise.all([
      request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
        .set('Cookie', staff.cookie)
        .send({
          idempotencyKey: key2,
          items: [{ productId: prodA.id, quantity: 4 }],
        }),
      request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
        .set('Cookie', manager.cookie)
        .send({
          idempotencyKey: key2,
          items: [{ productId: prodA.id, quantity: 4 }],
        }),
    ]);

    expect(c1.status).toBe(200);
    expect(c2.status).toBe(200);
    const replayFlags = [c1.body.idempotentReplay, c2.body.idempotentReplay].sort();
    expect(replayFlags).toEqual([false, true]);

    const [prodAAfterConcurrent] = await dbService.db
      .select({ quantityOnHand: products.quantityOnHand })
      .from(products)
      .where(eq(products.id, prodA.id));
    // Must be 10 (6 + 4), NOT 14!
    expect(prodAAfterConcurrent.quantityOnHand).toBe(10);

    // 11. OVER-RECEIPT REJECTED: Trying to receive 6 of Product B (only 5 ordered) fails with 409
    const overErr = await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
      .set('Cookie', staff.cookie)
      .set('Idempotency-Key', `p5-over-${runId}`)
      .send({
        items: [{ productId: prodB.id, quantity: 6 }],
      })
      .expect(409);
    expect(overErr.body.code).toBe('OVER_RECEIPT_NOT_ALLOWED');

    // 12. Partly received PO cannot be cancelled, only closed
    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${draftPo.id}/cancel`)
      .set('Cookie', manager.cookie)
      .expect(409);

    const closedPo = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${draftPo.id}/close`)
        .set('Cookie', manager.cookie)
        .expect(200)
    ).body;
    expect(closedPo.status).toBe('closed');

    // Cannot receive on a closed PO with a new key
    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${draftPo.id}/receive`)
      .set('Cookie', staff.cookie)
      .set('Idempotency-Key', `p5-closed-recv-${runId}`)
      .send({ items: [{ productId: prodB.id, quantity: 1 }] })
      .expect(409);

    // 13. FULL RECEIVE + REPLAY ON ALREADY-RECEIVED ORDER + WEIGHTED AVERAGE COST UPDATE
    const po2 = (
      await request(app.getHttpServer())
        .post('/api/v1/purchase-orders')
        .set('Cookie', manager.cookie)
        .send({
          supplierId: supplier.id,
          items: [
            { productId: prodA.id, quantity: 10, unitCost: 160 },
            { productId: prodB.id, quantity: 5, unitCost: 220 },
          ],
        })
        .expect(201)
    ).body;

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${po2.id}/order`)
      .set('Cookie', manager.cookie)
      .expect(200);

    const fullKey = `p5-full-${runId}`;
    const fullRecv = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${po2.id}/receive`)
        .set('Cookie', manager.cookie)
        .set('Idempotency-Key', fullKey)
        .send({
          items: [
            { productId: prodA.id, quantity: 10 },
            { productId: prodB.id, quantity: 5 },
          ],
        })
        .expect(200)
    ).body;
    expect(fullRecv.idempotentReplay).toBe(false);
    expect(fullRecv.order.status).toBe('received');

    // Replay same key even after PO transitioned to 'received' -> still 200 idempotent replay!
    const fullReplay = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${po2.id}/receive`)
        .set('Cookie', manager.cookie)
        .set('Idempotency-Key', fullKey)
        .send({
          items: [
            { productId: prodA.id, quantity: 10 },
            { productId: prodB.id, quantity: 5 },
          ],
        })
        .expect(200)
    ).body;
    expect(fullReplay.idempotentReplay).toBe(true);
    expect(fullReplay.order.status).toBe('received');

    // Weighted average cost for prodA: (10 * 120 + 10 * 160) / 20 = 140.0000
    const [prodAFinal] = await dbService.db
      .select({
        quantityOnHand: products.quantityOnHand,
        averageCost: products.averageCost,
      })
      .from(products)
      .where(eq(products.id, prodA.id));
    expect(prodAFinal.quantityOnHand).toBe(20);
    expect(prodAFinal.averageCost).toBe('140.0000');

    // 14. CANCEL FLOWS: Cancel a draft PO and an ordered PO
    const po3 = (
      await request(app.getHttpServer())
        .post('/api/v1/purchase-orders')
        .set('Cookie', manager.cookie)
        .send({
          supplierId: supplier.id,
          items: [{ productId: prodB.id, quantity: 2, unitCost: 210 }],
        })
        .expect(201)
    ).body;

    const cancelledDraft = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${po3.id}/cancel`)
        .set('Cookie', manager.cookie)
        .expect(200)
    ).body;
    expect(cancelledDraft.status).toBe('cancelled');

    const po4 = (
      await request(app.getHttpServer())
        .post('/api/v1/purchase-orders')
        .set('Cookie', manager.cookie)
        .send({
          supplierId: supplier.id,
          items: [{ productId: prodB.id, quantity: 2, unitCost: 210 }],
        })
        .expect(201)
    ).body;
    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${po4.id}/order`)
      .set('Cookie', manager.cookie)
      .expect(200);
    const cancelledOrdered = (
      await request(app.getHttpServer())
        .post(`/api/v1/purchase-orders/${po4.id}/cancel`)
        .set('Cookie', manager.cookie)
        .expect(200)
    ).body;
    expect(cancelledOrdered.status).toBe('cancelled');

    // 15. LEDGER RECONCILIATION for both prodA and prodB
    for (const pid of [prodA.id, prodB.id]) {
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

    // 16. AUDIT LOGS recorded for PO1 lifecycle
    const po1Audit = await dbService.db
      .select({ action: auditLogs.action })
      .from(auditLogs)
      .where(
        and(
          eq(auditLogs.entityType, 'purchase_order'),
          eq(auditLogs.entityId, draftPo.id),
        ),
      );
    const actions = po1Audit.map((row) => row.action);
    expect(actions).toContain('purchase_order.created');
    expect(actions).toContain('purchase_order.updated');
    expect(actions).toContain('purchase_order.ordered');
    expect(actions).toContain('purchase_order.received');
    expect(actions).toContain('purchase_order.closed');
  }, 60_000);
});
