import { INestApplication } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { inArray } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureApp } from '../src/app.setup';
import { hashPassword } from '../src/common/auth/password.util';
import { DbService } from '../src/db/db.service';
import { categories, products, suppliers, users } from '../src/db/schema';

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

/** Minimal RFC 4180 CSV parser for verifying exported CSV totals against JSON totals. */
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"' && text[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && text[i + 1] === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i++;
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }
  return rows;
}

function sumCents(values: string[]): string {
  let cents = 0n;
  for (const raw of values) {
    const trimmed = raw.replace(/^'/, '').trim();
    const neg = trimmed.startsWith('-');
    const unsigned = neg ? trimmed.slice(1) : trimmed;
    const [w, f = ''] = unsigned.split('.');
    const val = BigInt(w || '0') * 100n + BigInt(f.padEnd(2, '0').slice(0, 2));
    cents += neg ? -val : val;
  }
  const neg = cents < 0n;
  const abs = neg ? -cents : cents;
  return `${neg ? '-' : ''}${(abs / 100n).toString()}.${(abs % 100n).toString().padStart(2, '0')}`;
}

describe('Phase 7: Real PostgreSQL Low-Stock, Dashboard, Reports, CSV Parity & Audit (e2e-db)', () => {
  let app: INestApplication;
  let dbService: DbService;

  const runId = randomUUID().slice(0, 8);
  const password = 'TestPassword123!';
  const adminEmail = `p7-admin-${runId}@test.local`;
  const staffEmail = `p7-staff-${runId}@test.local`;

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
          name: 'P7 Admin',
          email: adminEmail,
          passwordHash,
          role: 'admin',
          isActive: true,
        },
        {
          name: 'P7 Staff',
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
      .values({ name: `P7-Reports-${runId}` })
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

  it('matches CSV totals to JSON screen totals, escapes formula cells, enforces low-stock thresholds, and records price-change audit diffs', async () => {
    const admin = await loginAs(adminEmail);
    const staff = await loginAs(staffEmail);

    const testStartIso = new Date(Date.now() - 2_000).toISOString();

    const supplier = (
      await request(app.getHttpServer())
        .post('/api/v1/suppliers')
        .set('Cookie', admin.cookie)
        .send({ name: `@Supplier-${runId}` })
        .expect(201)
    ).body;
    createdSupplierIds.push(supplier.id);

    // Product 1: formula-like name, quantity 5 <= minStockLevel 5 -> LOW STOCK
    const prodLow = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', admin.cookie)
        .send({
          sku: `P7-LOW-${runId}`,
          name: `+Widget, "Pro" ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 250,
          minStockLevel: 5,
        })
        .expect(201)
    ).body;

    // Product 2: quantity 10 > minStockLevel 3 -> IN STOCK (not low)
    const prodOk = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', admin.cookie)
        .send({
          sku: `P7-OK-${runId}`,
          name: `Standard Item ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'box',
          sellingPrice: 500,
          minStockLevel: 3,
        })
        .expect(201)
    ).body;

    // Product 3: quantity 0 <= minStockLevel 2 -> OUT OF STOCK
    const prodOut = (
      await request(app.getHttpServer())
        .post('/api/v1/products')
        .set('Cookie', admin.cookie)
        .send({
          sku: `P7-OUT-${runId}`,
          name: `Empty Item ${runId}`,
          categoryId: createdCategoryIds[0],
          unit: 'piece',
          sellingPrice: 120,
          minStockLevel: 2,
        })
        .expect(201)
    ).body;

    createdProductIds.push(prodLow.id, prodOk.id, prodOut.id);

    // Purchase order -> order -> receive 7 of prodLow @ 100.25 and 12 of prodOk @ 200.50
    const po = (
      await request(app.getHttpServer())
        .post('/api/v1/purchase-orders')
        .set('Cookie', admin.cookie)
        .send({
          supplierId: supplier.id,
          items: [
            { productId: prodLow.id, quantity: 7, unitCost: 100.25 },
            { productId: prodOk.id, quantity: 12, unitCost: 200.5 },
          ],
        })
        .expect(201)
    ).body;

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${po.id}/order`)
      .set('Cookie', admin.cookie)
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/purchase-orders/${po.id}/receive`)
      .set('Cookie', staff.cookie)
      .set('Idempotency-Key', `p7-rcpt-${runId}`)
      .send({
        items: [
          { productId: prodLow.id, quantity: 7 },
          { productId: prodOk.id, quantity: 12 },
        ],
      })
      .expect(200);

    // Sales order with formula-like customer name -> sell 2 of prodLow (leaves 5 == min 5!) and 2 of prodOk (leaves 10 > min 3)
    const so = (
      await request(app.getHttpServer())
        .post('/api/v1/sales-orders')
        .set('Cookie', staff.cookie)
        .send({
          customerName: `=SUM(1+1) Buyer ${runId}`,
          customerPhone: '01799999999',
          items: [
            { productId: prodLow.id, quantity: 2, unitPrice: 250 },
            { productId: prodOk.id, quantity: 2, unitPrice: 500 },
          ],
        })
        .expect(201)
    ).body;

    await request(app.getHttpServer())
      .post(`/api/v1/sales-orders/${so.id}/confirm`)
      .set('Cookie', staff.cookie)
      .expect(200);

    const testEndIso = new Date(Date.now() + 2_000).toISOString();

    // 1. FR7 LOW-STOCK CHECK
    const staffLow = (
      await request(app.getHttpServer())
        .get('/api/v1/reports/low-stock')
        .set('Cookie', staff.cookie)
        .expect(200)
    ).body;
    const lowIds = new Set(
      staffLow.data.map((i: { productId: string }) => i.productId),
    );
    expect(lowIds.has(prodLow.id)).toBe(true); // 5 <= 5
    expect(lowIds.has(prodOut.id)).toBe(true); // 0 <= 2
    expect(lowIds.has(prodOk.id)).toBe(false); // 10 > 3
    expect('averageCost' in staffLow.data[0]).toBe(false);

    // 2. STOCK VALUATION: JSON vs CSV exact parity + formula escaping
    const catId = createdCategoryIds[0];
    const stockJson = (
      await request(app.getHttpServer())
        .get(`/api/v1/reports/stock-value?categoryId=${catId}`)
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;

    const stockCsvRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/stock-value?categoryId=${catId}&format=csv`)
      .set('Cookie', admin.cookie)
      .expect(200);
    expect(stockCsvRes.headers['content-type']).toContain('text/csv');

    const stockRows = parseCsv(stockCsvRes.text);
    const stockDataRows = stockRows.slice(1);
    expect(stockDataRows).toHaveLength(stockJson.data.length);
    // Column 7 is Stock Value (BDT), Column 9 is Potential Revenue (BDT), Column 4 is Quantity On Hand
    expect(sumCents(stockDataRows.map((r) => r[7]))).toBe(
      stockJson.summary.totalStockValue,
    );
    expect(sumCents(stockDataRows.map((r) => r[9]))).toBe(
      stockJson.summary.totalPotentialRevenue,
    );
    const csvTotalUnits = stockDataRows.reduce(
      (acc, r) => acc + Number.parseInt(r[4], 10),
      0,
    );
    expect(csvTotalUnits).toBe(stockJson.summary.totalUnits);
    // Verify formula escaping on product name starting with '+'
    const prodLowCsvRow = stockDataRows.find((r) => r[0] === prodLow.sku);
    expect(prodLowCsvRow?.[1]).toBe(`'+Widget, "Pro" ${runId}`);

    // 3. SALES REPORT: JSON vs CSV exact parity + formula escaping on customerName
    const salesJson = (
      await request(app.getHttpServer())
        .get(
          `/api/v1/reports/sales?from=${encodeURIComponent(testStartIso)}&to=${encodeURIComponent(testEndIso)}`,
        )
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;
    expect(salesJson.data.length).toBeGreaterThanOrEqual(1);

    const salesCsvRes = await request(app.getHttpServer())
      .get(
        `/api/v1/reports/sales?from=${encodeURIComponent(testStartIso)}&to=${encodeURIComponent(testEndIso)}&format=csv`,
      )
      .set('Cookie', admin.cookie)
      .expect(200);
    const salesDataRows = parseCsv(salesCsvRes.text).slice(1);
    expect(salesDataRows).toHaveLength(salesJson.data.length);
    // Col 7: Revenue, Col 8: Cost, Col 9: Gross Profit
    expect(sumCents(salesDataRows.map((r) => r[7]))).toBe(
      salesJson.summary.totalRevenue,
    );
    expect(sumCents(salesDataRows.map((r) => r[8]))).toBe(
      salesJson.summary.totalCost,
    );
    expect(sumCents(salesDataRows.map((r) => r[9]))).toBe(
      salesJson.summary.grossProfit,
    );
    const formulaSaleRow = salesDataRows.find((r) =>
      r[2].includes(`Buyer ${runId}`),
    );
    expect(formulaSaleRow?.[2]).toBe(`'=SUM(1+1) Buyer ${runId}`);

    // 4. PURCHASES REPORT: JSON vs CSV exact parity + formula escaping on supplierName
    const purchJson = (
      await request(app.getHttpServer())
        .get(
          `/api/v1/reports/purchases?supplierId=${supplier.id}&from=${encodeURIComponent(testStartIso)}&to=${encodeURIComponent(testEndIso)}`,
        )
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;
    expect(purchJson.data).toHaveLength(1);

    const purchCsvRes = await request(app.getHttpServer())
      .get(
        `/api/v1/reports/purchases?supplierId=${supplier.id}&from=${encodeURIComponent(testStartIso)}&to=${encodeURIComponent(testEndIso)}&format=csv`,
      )
      .set('Cookie', admin.cookie)
      .expect(200);
    const purchDataRows = parseCsv(purchCsvRes.text).slice(1);
    expect(purchDataRows).toHaveLength(1);
    // Col 7: Ordered Cost, Col 8: Received Cost, Col 2: Supplier
    expect(sumCents(purchDataRows.map((r) => r[7]))).toBe(
      purchJson.summary.totalOrderedCost,
    );
    expect(sumCents(purchDataRows.map((r) => r[8]))).toBe(
      purchJson.summary.totalReceivedCost,
    );
    expect(purchDataRows[0][2]).toBe(`'@Supplier-${runId}`);

    // 5. DASHBOARD CONSISTENCY
    const dashboard = (
      await request(app.getHttpServer())
        .get('/api/v1/reports/dashboard')
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;
    const fullStockVal = (
      await request(app.getHttpServer())
        .get('/api/v1/reports/stock-value')
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;
    expect(dashboard.kpis.totalStockValue).toBe(
      fullStockVal.summary.totalStockValue,
    );
    expect(dashboard.kpis.lowStockCount).toBe(staffLow.meta.total);
    expect(dashboard.recentMovements.length).toBeGreaterThan(0);
    expect(Array.isArray(dashboard.charts.topSellingProducts)).toBe(true);
    const soldProdOk = (
      dashboard.charts.topSellingProducts as Array<{
        productId: string;
        unitsSold: number;
        orderCount: number;
        revenue: number;
      }>
    ).find((p) => p.productId === prodOk.id);
    if (soldProdOk) {
      expect(soldProdOk.unitsSold).toBe(2);
      expect(soldProdOk.orderCount).toBe(1);
      expect(soldProdOk.revenue).toBe(1000);
    }

    // 6. FR10 AUDIT LOG: Price change shows both old and new prices
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${prodOk.id}`)
      .set('Cookie', admin.cookie)
      .send({ sellingPrice: 575 })
      .expect(200);

    const auditRes = (
      await request(app.getHttpServer())
        .get(
          `/api/v1/audit-logs?entityType=product&entityId=${prodOk.id}&action=product.updated`,
        )
        .set('Cookie', admin.cookie)
        .expect(200)
    ).body;
    expect(auditRes.data.length).toBeGreaterThanOrEqual(1);
    expect(auditRes.data[0].before.sellingPrice).toBe('500.00');
    expect(auditRes.data[0].after.sellingPrice).toBe('575.00');
  }, 60_000);
});
