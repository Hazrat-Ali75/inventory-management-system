import { resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';
import { sql } from 'drizzle-orm';
import { hashPassword } from '../common/auth/password.util';
import { createDatabaseClient } from './client';
import {
  buildDemoUsers,
  DEMO_CATEGORIES,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_SALES_ORDERS,
  DEMO_SUPPLIERS,
  formatDemoInvoiceNumber,
  simulateDemoLedger,
} from './demo-data';
import {
  auditLogs,
  categories,
  goodsReceipts,
  invoiceCounters,
  products,
  productSuppliers,
  purchaseOrderItems,
  purchaseOrders,
  refreshTokens,
  salesOrderItems,
  salesOrders,
  stockMovements,
  suppliers,
  users,
} from './schema';

loadEnv({ path: resolve(__dirname, '../../../../.env') });
loadEnv({ path: resolve(__dirname, '../../.env') });

function daysAgoDate(daysAgo: number, offsetMinutes = 0): Date {
  const ms = Date.now() - daysAgo * 24 * 60 * 60 * 1000 + offsetMinutes * 60_000;
  return new Date(ms);
}

async function seedDemo(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run the demo seed script.');
  }

  const args = new Set(process.argv.slice(2));
  const shouldReset = args.has('--reset');
  const forceFlag = args.has('--force');
  const allowReset = process.env.ALLOW_DEMO_RESET === 'true' || forceFlag;

  if (shouldReset && !allowReset) {
    throw new Error(
      'Refusing to reset database without ALLOW_DEMO_RESET=true or --force flag.',
    );
  }

  const demoUsers = buildDemoUsers(process.env);
  const { productStates, movements, salesItemCostSnapshots } =
    simulateDemoLedger();

  const { pool, db } = createDatabaseClient(databaseUrl);

  try {
    const existingDemoPo = await db
      .select({ id: purchaseOrders.id })
      .from(purchaseOrders)
      .where(sql`${purchaseOrders.number} = 'PO-DEMO-0001'`)
      .limit(1);

    if (!shouldReset && existingDemoPo.length > 0) {
      console.log(
        'Demo data already exists (PO-DEMO-0001 found). Run with --reset (and ALLOW_DEMO_RESET=true) to wipe and re-seed.',
      );
      return;
    }

    const passwordHashes = new Map<string, string>();
    for (const user of demoUsers) {
      passwordHashes.set(user.key, await hashPassword(user.password));
    }

    await db.transaction(async (tx) => {
      if (shouldReset) {
        await tx.delete(auditLogs);
        await tx.delete(stockMovements);
        await tx.delete(salesOrderItems);
        await tx.delete(salesOrders);
        await tx.delete(goodsReceipts);
        await tx.delete(purchaseOrderItems);
        await tx.delete(purchaseOrders);
        await tx.delete(productSuppliers);
        await tx.delete(products);
        await tx.delete(suppliers);
        await tx.delete(categories);
        await tx.delete(invoiceCounters);
        await tx.delete(refreshTokens);
        await tx.delete(users);
      }

      // 1. Users (admin, manager, staff)
      const userIdByKey = new Map<'admin' | 'manager' | 'staff', string>();
      for (const spec of demoUsers) {
        const existing = await tx
          .select({ id: users.id })
          .from(users)
          .where(sql`lower(${users.email}) = ${spec.email}`)
          .limit(1);

        if (existing.length > 0) {
          userIdByKey.set(spec.key, existing[0].id);
        } else {
          const [inserted] = await tx
            .insert(users)
            .values({
              name: spec.name,
              email: spec.email,
              passwordHash: passwordHashes.get(spec.key)!,
              role: spec.role,
              isActive: true,
            })
            .returning({ id: users.id });
          userIdByKey.set(spec.key, inserted.id);
        }
      }

      // 2. Categories
      const categoryIdByName = new Map<string, string>();
      for (const name of DEMO_CATEGORIES) {
        const existing = await tx
          .select({ id: categories.id })
          .from(categories)
          .where(sql`lower(${categories.name}) = ${name.toLowerCase()}`)
          .limit(1);

        if (existing.length > 0) {
          categoryIdByName.set(name, existing[0].id);
        } else {
          const [inserted] = await tx
            .insert(categories)
            .values({ name })
            .returning({ id: categories.id });
          categoryIdByName.set(name, inserted.id);
        }
      }

      // 3. Suppliers
      const supplierIdByKey = new Map<string, string>();
      for (const sup of DEMO_SUPPLIERS) {
        const [inserted] = await tx
          .insert(suppliers)
          .values({
            name: sup.name,
            contactPerson: sup.contactPerson,
            phone: sup.phone,
            email: sup.email,
            address: sup.address,
          })
          .returning({ id: suppliers.id });
        supplierIdByKey.set(sup.key, inserted.id);
      }

      // 4. Products + supplier links
      const productIdBySku = new Map<string, string>();
      for (const prod of DEMO_PRODUCTS) {
        const state = productStates.get(prod.sku)!;
        const [inserted] = await tx
          .insert(products)
          .values({
            sku: prod.sku,
            name: prod.name,
            categoryId: categoryIdByName.get(prod.category)!,
            unit: prod.unit,
            averageCost: state.averageCost,
            sellingPrice: prod.sellingPrice,
            quantityOnHand: state.quantityOnHand,
            minStockLevel: prod.minStockLevel,
            archivedAt: prod.archived ? daysAgoDate(8) : null,
            createdAt: daysAgoDate(16),
          })
          .returning({ id: products.id });

        productIdBySku.set(prod.sku, inserted.id);

        for (const link of prod.suppliers) {
          await tx.insert(productSuppliers).values({
            productId: inserted.id,
            supplierId: supplierIdByKey.get(link.supplierKey)!,
            lastUnitCost: link.lastUnitCost,
          });
        }
      }

      // 5. Purchase orders + items + receipts
      const referenceIdByKey = new Map<string, string>();
      for (const po of DEMO_PURCHASE_ORDERS) {
        const [insertedPo] = await tx
          .insert(purchaseOrders)
          .values({
            number: po.number,
            supplierId: supplierIdByKey.get(po.supplierKey)!,
            status: po.status,
            createdBy: userIdByKey.get(po.createdByKey)!,
            orderedAt:
              po.orderedDaysAgo !== null
                ? daysAgoDate(po.orderedDaysAgo)
                : null,
            createdAt: daysAgoDate(po.daysAgo),
          })
          .returning({ id: purchaseOrders.id });

        referenceIdByKey.set(po.key, insertedPo.id);

        for (const item of po.items) {
          await tx.insert(purchaseOrderItems).values({
            purchaseOrderId: insertedPo.id,
            productId: productIdBySku.get(item.sku)!,
            quantity: item.quantity,
            receivedQuantity: item.receivedQuantity,
            unitCost: item.unitCost,
          });
        }

        for (const receipt of po.receipts) {
          await tx.insert(goodsReceipts).values({
            purchaseOrderId: insertedPo.id,
            idempotencyKey: receipt.idempotencyKey,
            receivedBy: userIdByKey.get(receipt.receivedByKey)!,
            createdAt: daysAgoDate(receipt.daysAgo),
          });
        }
      }

      // 6. Sales orders + items + invoice counter
      const currentYear = new Date().getUTCFullYear();
      let baseInvoiceSeq = 0;

      if (!shouldReset) {
        const [existingCounter] = await tx
          .select({ lastNumber: invoiceCounters.lastNumber })
          .from(invoiceCounters)
          .where(sql`${invoiceCounters.year} = ${currentYear}`)
          .limit(1);

        const prefix = `INV-${currentYear}-`;
        const existingInvoices = await tx
          .select({ invoiceNumber: salesOrders.invoiceNumber })
          .from(salesOrders)
          .where(sql`${salesOrders.invoiceNumber} LIKE ${`${prefix}%`}`);

        baseInvoiceSeq = existingCounter?.lastNumber ?? 0;
        for (const row of existingInvoices) {
          if (!row.invoiceNumber) continue;
          const suffix = Number.parseInt(
            row.invoiceNumber.slice(prefix.length),
            10,
          );
          if (Number.isInteger(suffix) && suffix > baseInvoiceSeq) {
            baseInvoiceSeq = suffix;
          }
        }
      }

      let maxInvoiceSeq = baseInvoiceSeq;
      const invoiceNumberByKey = new Map<string, string>();

      for (const so of DEMO_SALES_ORDERS) {
        const assignedSeq =
          so.invoiceSequence !== null
            ? baseInvoiceSeq + so.invoiceSequence
            : null;
        const invoiceNumber =
          assignedSeq !== null
            ? formatDemoInvoiceNumber(currentYear, assignedSeq)
            : null;
        if (assignedSeq !== null && assignedSeq > maxInvoiceSeq) {
          maxInvoiceSeq = assignedSeq;
        }
        if (invoiceNumber) {
          invoiceNumberByKey.set(so.key, invoiceNumber);
        }

        const total = so.items
          .reduce(
            (sum, item) => sum + item.quantity * Number.parseFloat(item.unitPrice),
            0,
          )
          .toFixed(2);

        const [insertedSo] = await tx
          .insert(salesOrders)
          .values({
            invoiceNumber,
            customerName: so.customerName,
            customerPhone: so.customerPhone,
            status: so.status,
            total,
            createdBy: userIdByKey.get(so.createdByKey)!,
            confirmedAt:
              so.confirmedDaysAgo !== null
                ? daysAgoDate(so.confirmedDaysAgo)
                : null,
            cancelledAt:
              so.cancelledDaysAgo !== null
                ? daysAgoDate(so.cancelledDaysAgo)
                : null,
            createdAt: daysAgoDate(so.daysAgo),
          })
          .returning({ id: salesOrders.id });

        referenceIdByKey.set(so.key, insertedSo.id);

        for (const item of so.items) {
          const snapshotCost =
            salesItemCostSnapshots.get(`${so.key}:${item.sku}`) ??
            productStates.get(item.sku)!.averageCost;
          await tx.insert(salesOrderItems).values({
            salesOrderId: insertedSo.id,
            productId: productIdBySku.get(item.sku)!,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            unitCost: snapshotCost,
          });
        }
      }

      await tx
        .insert(invoiceCounters)
        .values({ year: currentYear, lastNumber: maxInvoiceSeq })
        .onConflictDoUpdate({
          target: invoiceCounters.year,
          set: { lastNumber: maxInvoiceSeq },
        });

      // 7. Stock movements (in exact simulated order)
      for (let i = 0; i < movements.length; i++) {
        const mv = movements[i];
        const refId =
          mv.referenceKey !== null
            ? (referenceIdByKey.get(mv.referenceKey) ?? null)
            : null;

        await tx.insert(stockMovements).values({
          productId: productIdBySku.get(mv.sku)!,
          type: mv.type,
          quantity: mv.quantity,
          quantityAfter: mv.quantityAfter,
          referenceType: mv.referenceType,
          referenceId: refId,
          reason: mv.reason,
          userId: userIdByKey.get(mv.actorKey)!,
          createdAt: daysAgoDate(mv.daysAgo, i),
        });
      }

      // 8. Audit logs (including a price update showing before & after values)
      const mouseId = productIdBySku.get('ELC-1001')!;
      const tapeId = productIdBySku.get('PKG-3002')!;
      const po1Id = referenceIdByKey.get('po-1')!;
      const so1Id = referenceIdByKey.get('so-1')!;
      const so3Id = referenceIdByKey.get('so-3')!;

      await tx.insert(auditLogs).values([
        {
          userId: userIdByKey.get('admin')!,
          action: 'product.create',
          entityType: 'product',
          entityId: mouseId,
          before: null,
          after: { sku: 'ELC-1001', name: 'Wireless Optical Mouse', sellingPrice: '800.00' },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(16),
        },
        {
          userId: userIdByKey.get('manager')!,
          action: 'product.update',
          entityType: 'product',
          entityId: mouseId,
          before: { sellingPrice: '800.00' },
          after: { sellingPrice: '850.00' },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(11),
        },
        {
          userId: userIdByKey.get('staff')!,
          action: 'purchase_order.receive',
          entityType: 'purchase_order',
          entityId: po1Id,
          before: { status: 'ordered' },
          after: { status: 'received', idempotencyKey: 'demo-rcpt-po-0001-full' },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(10),
        },
        {
          userId: userIdByKey.get('staff')!,
          action: 'sales_order.confirm',
          entityType: 'sales_order',
          entityId: so1Id,
          before: { status: 'draft' },
          after: {
            status: 'confirmed',
            invoiceNumber: invoiceNumberByKey.get('so-1') ?? formatDemoInvoiceNumber(currentYear, 1),
          },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(5),
        },
        {
          userId: userIdByKey.get('manager')!,
          action: 'sales_order.cancel',
          entityType: 'sales_order',
          entityId: so3Id,
          before: { status: 'confirmed' },
          after: {
            status: 'cancelled',
            invoiceNumber: invoiceNumberByKey.get('so-3') ?? formatDemoInvoiceNumber(currentYear, 3),
            voided: true,
          },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(2),
        },
        {
          userId: userIdByKey.get('manager')!,
          action: 'stock.adjust',
          entityType: 'product',
          entityId: tapeId,
          before: { quantityOnHand: 13 },
          after: { quantityOnHand: 12, reason: 'monthly cycle count reconciliation' },
          ip: '127.0.0.1',
          createdAt: daysAgoDate(2),
        },
      ]);
    });

    console.log(
      `${shouldReset ? 'Demo database reset and seeded' : 'Demo data seeded'} successfully:`,
    );
    console.log(`  - Users: ${demoUsers.map((u) => `${u.role}=${u.email}`).join(', ')}`);
    console.log(`  - Categories: ${DEMO_CATEGORIES.length}`);
    console.log(`  - Suppliers: ${DEMO_SUPPLIERS.length}`);
    console.log(`  - Products: ${DEMO_PRODUCTS.length}`);
    console.log(`  - Purchase orders: ${DEMO_PURCHASE_ORDERS.length}`);
    console.log(`  - Sales orders: ${DEMO_SALES_ORDERS.length}`);
    console.log(`  - Stock movements: ${movements.length}`);
  } finally {
    await pool.end();
  }
}

seedDemo().catch((error: unknown) => {
  console.error('Demo seed failed:', error);
  process.exit(1);
});
