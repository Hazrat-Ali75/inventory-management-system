import { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { eq, inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { unlink } from 'node:fs/promises';
import { basename, join } from 'node:path';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/auth/password.util';
import type { AppConfig } from '../src/common/config/env.config';
import { DbService } from '../src/db/db.service';
import {
  categories,
  products,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  suppliers,
  users,
} from '../src/db/schema';
import { resolveUploadDirectory } from '../src/products/product-image.util';

// Minimal valid 1x1 transparent PNG
const TINY_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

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

describe('Phase 3: Real PostgreSQL Products, Suppliers & 1,000-Product Filter (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;
  let uploadDir: string;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';
  const adminEmail = `p3-admin-${runId}@test.local`;
  const staffEmail = `p3-staff-${runId}@test.local`;

  const createdUserIds: string[] = [];
  const createdCategoryIds: string[] = [];
  const createdSupplierIds: string[] = [];
  const createdProductIds: string[] = [];
  const createdPoIds: string[] = [];
  const uploadedFilenames: string[] = [];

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
    const configService = app.get<ConfigService<AppConfig, true>>(ConfigService);
    uploadDir = resolveUploadDirectory(
      configService.get('uploadDir', { infer: true }),
    );

    const passwordHash = await hashPassword(password);
    const insertedUsers = await dbService.db
      .insert(users)
      .values([
        {
          name: 'P3 Admin',
          email: adminEmail,
          passwordHash,
          role: 'admin',
          isActive: true,
        },
        {
          name: 'P3 Staff',
          email: staffEmail,
          passwordHash,
          role: 'staff',
          isActive: true,
        },
      ])
      .returning({ id: users.id });

    createdUserIds.push(...insertedUsers.map((u) => u.id));
  }, 30_000);

  afterAll(async () => {
    for (const filename of uploadedFilenames) {
      await unlink(join(uploadDir, filename)).catch(() => undefined);
    }

    if (dbService) {
      if (createdPoIds.length > 0) {
        await dbService.db
          .delete(purchaseOrderItems)
          .where(inArray(purchaseOrderItems.purchaseOrderId, createdPoIds));
        await dbService.db
          .delete(purchaseOrders)
          .where(inArray(purchaseOrders.id, createdPoIds));
      }
      if (createdProductIds.length > 0) {
        await dbService.db
          .delete(productSuppliers)
          .where(inArray(productSuppliers.productId, createdProductIds));
        await dbService.db
          .delete(products)
          .where(inArray(products.id, createdProductIds));
      }
      if (createdSupplierIds.length > 0) {
        await dbService.db
          .delete(suppliers)
          .where(inArray(suppliers.id, createdSupplierIds));
      }
      if (createdCategoryIds.length > 0) {
        await dbService.db
          .delete(categories)
          .where(inArray(categories.id, createdCategoryIds));
      }
      if (createdUserIds.length > 0) {
        await dbService.db
          .update(users)
          .set({ isActive: false, updatedAt: new Date() })
          .where(inArray(users.id, createdUserIds));
      }
    }

    if (app) {
      await app.close();
    }
  }, 60_000);

  async function loginAs(email: string) {
    const res = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password })
      .expect(200);
    const access = extractCookieValue(res.headers['set-cookie'], 'access_token');
    expect(access).toBeDefined();
    return { user: res.body.user, cookie: `access_token=${access}` };
  }

  it('enforces product/supplier rules, image upload, archive open-PO guard, price audit, and combined filters on 1,000 seeded products', async () => {
    const admin = await loginAs(adminEmail);
    const staff = await loginAs(staffEmail);

    // 1. Create 2 categories via API
    const catA = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Cookie', admin.cookie)
        .send({ name: `P3-Hardware-${runId}` })
        .expect(201)
    ).body;
    const catB = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Cookie', admin.cookie)
        .send({ name: `P3-Cables-${runId}` })
        .expect(201)
    ).body;
    createdCategoryIds.push(catA.id, catB.id);

    // 2. Create 2 suppliers via API
    const supA = (
      await request(app.getHttpServer())
        .post('/api/v1/suppliers')
        .set('Cookie', admin.cookie)
        .send({
          name: `P3 Alpha Supply ${runId}`,
          contactPerson: 'Rahim',
          phone: '+8801700001111',
          email: `alpha-${runId}@supplier.test`,
        })
        .expect(201)
    ).body;
    const supB = (
      await request(app.getHttpServer())
        .post('/api/v1/suppliers')
        .set('Cookie', admin.cookie)
        .send({ name: `P3 Beta Supply ${runId}` })
        .expect(201)
    ).body;
    createdSupplierIds.push(supA.id, supB.id);

    // 3. Create primary product & verify duplicate SKU rejected
    const primaryProd = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', admin.cookie)
        .send({
          sku: `P3-MAIN-${runId}`,
          name: `P3 Main Router ${runId}`,
          categoryId: catA.id,
          unit: 'piece',
          averageCost: 1500,
          sellingPrice: 2000,
          minStockLevel: 5,
        })
        .expect(201)
    ).body;
    createdProductIds.push(primaryProd.id);
    expect(primaryProd.quantityOnHand).toBe(0);

    // 3b. Category deletion: blocked when in use, allowed when unused & audited
    const blockedCategoryDelete = await request(app.getHttpServer())
      .delete(`/api/v1/categories/${catA.id}`)
      .set('Cookie', admin.cookie)
      .expect(409);
    expect(blockedCategoryDelete.body.code).toBe('CATEGORY_IN_USE');

    const unusedCat = (
      await request(app.getHttpServer())
        .post('/api/v1/categories')
        .set('Cookie', admin.cookie)
        .send({ name: `P3-TempDelete-${runId}` })
        .expect(201)
    ).body;

    const deletedCategoryRes = await request(app.getHttpServer())
      .delete(`/api/v1/categories/${unusedCat.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(deletedCategoryRes.body).toEqual({ success: true });

    const categoriesAfterDelete = await request(app.getHttpServer())
      .get('/api/v1/categories')
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(
      (categoriesAfterDelete.body.data as Array<{ id: string }>).some(
        (c) => c.id === unusedCat.id,
      ),
    ).toBe(false);

    const catDeleteAudit = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?entityType=category&entityId=${unusedCat.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(
      (catDeleteAudit.body.data as Array<{ action: string }>).some(
        (entry) => entry.action === 'category.deleted',
      ),
    ).toBe(true);

    // Case-insensitive duplicate SKU -> 409
    await request(app.getHttpServer())
      .post('/api/v1/products')
      .set('Cookie', admin.cookie)
      .send({
        sku: `p3-main-${runId}`,
        name: 'Duplicate SKU Product',
        categoryId: catA.id,
        unit: 'piece',
        sellingPrice: 2000,
      })
      .expect(409);

    // 4. Price change records old and new sellingPrice in audit_logs (FR10)
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${primaryProd.id}`)
      .set('Cookie', admin.cookie)
      .send({ sellingPrice: 2450 })
      .expect(200);

    const priceAudit = await request(app.getHttpServer())
      .get(`/api/v1/audit-logs?entityType=product&entityId=${primaryProd.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    const priceUpdateEntry = (
      priceAudit.body.data as Array<{
        action: string;
        before: Record<string, unknown> | null;
        after: Record<string, unknown> | null;
      }>
    ).find((e) => e.action === 'product.updated');
    expect(priceUpdateEntry?.before?.sellingPrice).toBe('2000.00');
    expect(priceUpdateEntry?.after?.sellingPrice).toBe('2450.00');

    // 5. Image upload (valid PNG accepted, non-image rejected)
    const uploadRes = await request(app.getHttpServer())
      .post(`/api/v1/products/${primaryProd.id}/image`)
      .set('Cookie', admin.cookie)
      .attach('file', TINY_PNG, {
        filename: 'router.png',
        contentType: 'image/png',
      })
      .expect(200);
    expect(uploadRes.body.imageUrl).toMatch(/^\/api\/v1\/uploads\/.+\.png$/);
    uploadedFilenames.push(basename(uploadRes.body.imageUrl as string));

    // Fetch uploaded image back
    const servedImg = await request(app.getHttpServer())
      .get(uploadRes.body.imageUrl as string)
      .expect(200);
    expect(servedImg.headers['content-type']).toBe('image/png');

    // Spoofed non-image rejected
    await request(app.getHttpServer())
      .post(`/api/v1/products/${primaryProd.id}/image`)
      .set('Cookie', admin.cookie)
      .attach('file', Buffer.from('not a real png file'), {
        filename: 'fake.png',
        contentType: 'image/png',
      })
      .expect(400);

    // 6. Link supplier & check supplier detail lists products and POs
    await request(app.getHttpServer())
      .put(`/api/v1/suppliers/${supA.id}/products/${primaryProd.id}`)
      .set('Cookie', admin.cookie)
      .send({ lastUnitCost: 1480 })
      .expect(200);

    // Staff reads product detail -> no averageCost and no lastUnitCost
    const staffProdDetail = await request(app.getHttpServer())
      .get(`/api/v1/products/${primaryProd.id}`)
      .set('Cookie', staff.cookie)
      .expect(200);
    expect('averageCost' in staffProdDetail.body).toBe(false);
    expect('lastUnitCost' in staffProdDetail.body.suppliers[0]).toBe(false);

    // 7. Archive blocked while product is on an open purchase order
    const [openPo] = await dbService.db
      .insert(purchaseOrders)
      .values({
        number: `PO-P3-${runId}`,
        supplierId: supA.id,
        status: 'ordered',
        createdBy: admin.user.id,
        orderedAt: new Date(),
      })
      .returning({ id: purchaseOrders.id });
    createdPoIds.push(openPo.id);

    await dbService.db.insert(purchaseOrderItems).values({
      purchaseOrderId: openPo.id,
      productId: primaryProd.id,
      quantity: 10,
      receivedQuantity: 0,
      unitCost: '1480.0000',
    });

    const blockedArchive = await request(app.getHttpServer())
      .post(`/api/v1/products/${primaryProd.id}/archive`)
      .set('Cookie', admin.cookie)
      .expect(409);
    expect(blockedArchive.body.code).toBe('PRODUCT_ON_OPEN_PURCHASE_ORDER');

    // Supplier detail lists both linked product and purchase order
    const supDetail = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supA.id}`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(supDetail.body.products).toHaveLength(1);
    expect(supDetail.body.products[0].lastUnitCost).toBe('1480.0000');
    expect(supDetail.body.purchaseOrders).toHaveLength(1);
    expect(supDetail.body.purchaseOrders[0].number).toBe(`PO-P3-${runId}`);

    // Close PO then archive succeeds
    await dbService.db
      .update(purchaseOrders)
      .set({ status: 'received' })
      .where(eq(purchaseOrders.id, openPo.id));

    await request(app.getHttpServer())
      .post(`/api/v1/products/${primaryProd.id}/archive`)
      .set('Cookie', admin.cookie)
      .expect(200);

    // 8. Seed 1,000 products and test combined filters, sorting, and pagination
    const bulkRows: Array<typeof products.$inferInsert> = [];
    for (let i = 1; i <= 1000; i++) {
      const inCatA = i <= 500;
      const isSpecialTag = i % 10 === 0; // 100 items total; 50 in catA
      // For i in catA & specialTag (i = 10, 20, ..., 500 -> 50 items):
      // Make first 25 low-stock (qty 2, min 5), next 15 out-of-stock (qty 0, min 5), last 10 in-stock (qty 25, min 5)
      let qty = 25;
      if (inCatA && isSpecialTag) {
        if (i <= 250) qty = 2; // 25 items: low (qty 2 <= min 5)
        else if (i <= 400) qty = 0; // 15 items: out (qty 0 <= min 5)
        else qty = 25; // 10 items: in (qty 25 > min 5)
      } else if (i % 4 === 0) {
        qty = 0;
      }

      bulkRows.push({
        sku: `BULK-${runId}-${String(i).padStart(4, '0')}`,
        name: isSpecialTag
          ? `P3-${runId} Turbo Widget ${i}`
          : `P3-${runId} Standard Item ${i}`,
        categoryId: inCatA ? catA.id : catB.id,
        unit: 'piece',
        averageCost: (100 + i).toFixed(4),
        sellingPrice: (200 + i * 2).toFixed(2),
        quantityOnHand: qty,
        minStockLevel: 5,
      });
    }

    const insertedBulk: Array<{ id: string; sku: string }> = [];
    for (let offset = 0; offset < bulkRows.length; offset += 250) {
      const chunk = bulkRows.slice(offset, offset + 250);
      const rows = await dbService.db
        .insert(products)
        .values(chunk)
        .returning({ id: products.id, sku: products.sku });
      insertedBulk.push(...rows);
    }
    createdProductIds.push(...insertedBulk.map((p) => p.id));

    // Link first 300 bulk products (i = 1..300) to supB
    // Among catA + Turbo (i = 10, 20, ..., 300 -> 30 items):
    // - i = 10..250 -> 25 items have qty=2 (low)
    // - i = 260..300 -> 5 items have qty=0 (out, also <= min so low)
    // Total matching q="Turbo" + categoryId=catA + supplierId=supB + stockStatus=low = 30
    // Total matching q="Turbo" + categoryId=catA + supplierId=supB + stockStatus=out = 5
    const linkRows = insertedBulk.slice(0, 300).map((p) => ({
      productId: p.id,
      supplierId: supB.id,
      lastUnitCost: '150.0000',
    }));
    await dbService.db.insert(productSuppliers).values(linkRows);

    const startMs = Date.now();
    const combinedLow = await request(app.getHttpServer())
      .get(
        `/api/v1/products?q=${encodeURIComponent(`P3-${runId} Turbo`)}&categoryId=${catA.id}&supplierId=${supB.id}&stockStatus=low&sort=-price&page=1&limit=10`,
      )
      .set('Cookie', admin.cookie)
      .expect(200);
    const elapsedMs = Date.now() - startMs;

    expect(combinedLow.body.meta.total).toBe(30);
    expect(combinedLow.body.data).toHaveLength(10);
    expect(elapsedMs).toBeLessThan(2000);

    // Verify descending price sort
    const prices = (combinedLow.body.data as Array<{ sellingPrice: string }>).map(
      (p) => Number(p.sellingPrice),
    );
    for (let idx = 1; idx < prices.length; idx++) {
      expect(prices[idx]).toBeLessThanOrEqual(prices[idx - 1]);
    }

    // Verify combined out-of-stock filter
    const combinedOut = await request(app.getHttpServer())
      .get(
        `/api/v1/products?q=${encodeURIComponent(`P3-${runId} Turbo`)}&categoryId=${catA.id}&supplierId=${supB.id}&stockStatus=out`,
      )
      .set('Cookie', staff.cookie)
      .expect(200);

    expect(combinedOut.body.meta.total).toBe(5);
    expect('averageCost' in combinedOut.body.data[0]).toBe(false);
  }, 90_000);
});
