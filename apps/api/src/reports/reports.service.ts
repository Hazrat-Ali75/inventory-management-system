import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  gte,
  ilike,
  inArray,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from 'drizzle-orm';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import { DbService } from '../db/db.service';
import {
  categories,
  products,
  purchaseOrderItems,
  purchaseOrders,
  salesOrderItems,
  salesOrders,
  stockMovements,
  suppliers,
  users,
  type PurchaseOrderStatus,
} from '../db/schema';
import { canViewCost } from '../products/products.service';
import { buildCsvDocument } from './csv.util';
import type {
  QueryPurchasesReportDto,
  QuerySalesReportDto,
  QueryStockValueDto,
} from './dto/query-reports.dto';
import type {
  DashboardReportResponse,
  LowStockItemResponse,
  LowStockItemWithCost,
  LowStockReportResponse,
  PurchasesReportResponse,
  PurchasesReportRow,
  SalesReportResponse,
  SalesReportRow,
  StockValuationItem,
  StockValuationReportResponse,
} from './reports.types';

const SCALE_4 = 10_000n;
const ACTIVE_PURCHASE_REPORT_STATUSES: readonly PurchaseOrderStatus[] = [
  'ordered',
  'partly_received',
  'received',
  'closed',
];

function parseScaled4(value: string | number): bigint {
  const str = typeof value === 'number' ? value.toFixed(4) : value.trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intRaw, fracRaw = ''] = unsigned.split('.');
  const intPart = BigInt(intRaw || '0');
  const fracPart = BigInt(fracRaw.padEnd(4, '0').slice(0, 4));
  const scaled = intPart * SCALE_4 + fracPart;
  return negative ? -scaled : scaled;
}

function scaled4ToCents(scaled4: bigint): bigint {
  const negative = scaled4 < 0n;
  const abs = negative ? -scaled4 : scaled4;
  const cents = (abs + 50n) / 100n;
  return negative ? -cents : cents;
}

function parseCents(value: string | number): bigint {
  const str = typeof value === 'number' ? value.toFixed(2) : value.trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intRaw, fracRaw = ''] = unsigned.split('.');
  const intPart = BigInt(intRaw || '0');
  const fracPart = BigInt(fracRaw.padEnd(2, '0').slice(0, 2));
  const cents = intPart * 100n + fracPart;
  return negative ? -cents : cents;
}

function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

@Injectable()
export class ReportsService {
  constructor(private readonly dbService: DbService) {}

  async getLowStock(actor: AuthenticatedUser): Promise<LowStockReportResponse> {
    const rows = await this.queryLowStockRows();
    const includeCost = canViewCost(actor.role);

    let outOfStockCount = 0;
    let lowStockCount = 0;

    const data: LowStockItemResponse[] = rows.map((row) => {
      if (row.status === 'out') {
        outOfStockCount += 1;
      } else {
        lowStockCount += 1;
      }

      if (includeCost) {
        return row;
      }
      const { averageCost: _hidden, ...withoutCost } = row;
      return withoutCost;
    });

    return {
      data,
      meta: {
        total: data.length,
        outOfStockCount,
        lowStockCount,
      },
    };
  }

  buildLowStockCsv(
    report: LowStockReportResponse,
    includeCost: boolean,
  ): string {
    const headers = includeCost
      ? [
          'SKU',
          'Product Name',
          'Category',
          'Unit',
          'Status',
          'Quantity On Hand',
          'Min Stock Level',
          'Deficit',
          'Average Cost (BDT)',
        ]
      : [
          'SKU',
          'Product Name',
          'Category',
          'Unit',
          'Status',
          'Quantity On Hand',
          'Min Stock Level',
          'Deficit',
        ];

    const rows = report.data.map((item) => {
      const base = [
        item.sku,
        item.name,
        item.categoryName,
        item.unit,
        item.status === 'out' ? 'Out of Stock' : 'Low Stock',
        item.quantityOnHand,
        item.minStockLevel,
        item.deficit,
      ];
      if (includeCost && 'averageCost' in item) {
        base.push(item.averageCost);
      }
      return base;
    });

    return buildCsvDocument(headers, rows);
  }

  async getStockValue(
    query: QueryStockValueDto,
  ): Promise<StockValuationReportResponse> {
    const conditions: SQL[] = [isNull(products.archivedAt)];

    if (query.categoryId) {
      conditions.push(eq(products.categoryId, query.categoryId));
    }
    if (query.q && query.q.length > 0) {
      const pattern = `%${query.q}%`;
      const searchCond = or(
        ilike(products.name, pattern),
        ilike(products.sku, pattern),
      );
      if (searchCond) {
        conditions.push(searchCond);
      }
    }

    const rows = await this.dbService.db
      .select({
        productId: products.id,
        sku: products.sku,
        name: products.name,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unit: products.unit,
        quantityOnHand: products.quantityOnHand,
        minStockLevel: products.minStockLevel,
        averageCost: products.averageCost,
        sellingPrice: products.sellingPrice,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(and(...conditions))
      .orderBy(asc(products.name), asc(products.id));

    let totalUnits = 0;
    let totalStockValueCents = 0n;
    let totalPotentialRevenueCents = 0n;

    const computed: Array<{ item: StockValuationItem; valueCents: bigint }> =
      rows.map((row) => {
        const qtyBig = BigInt(row.quantityOnHand);
        const valueCents = scaled4ToCents(qtyBig * parseScaled4(row.averageCost));
        const potentialCents = qtyBig * parseCents(row.sellingPrice);

        totalUnits += row.quantityOnHand;
        totalStockValueCents += valueCents;
        totalPotentialRevenueCents += potentialCents;

        return {
          valueCents,
          item: {
            ...row,
            stockValue: formatCents(valueCents),
            potentialRevenue: formatCents(potentialCents),
          },
        };
      });

    computed.sort((a, b) => {
      if (a.valueCents !== b.valueCents) {
        return b.valueCents > a.valueCents ? 1 : -1;
      }
      return a.item.name.localeCompare(b.item.name);
    });

    return {
      data: computed.map((entry) => entry.item),
      summary: {
        productCount: computed.length,
        totalUnits,
        totalStockValue: formatCents(totalStockValueCents),
        totalPotentialRevenue: formatCents(totalPotentialRevenueCents),
      },
    };
  }

  buildStockValueCsv(report: StockValuationReportResponse): string {
    const headers = [
      'SKU',
      'Product Name',
      'Category',
      'Unit',
      'Quantity On Hand',
      'Min Stock Level',
      'Average Cost (BDT)',
      'Stock Value (BDT)',
      'Selling Price (BDT)',
      'Potential Revenue (BDT)',
    ];

    const rows = report.data.map((item) => [
      item.sku,
      item.name,
      item.categoryName,
      item.unit,
      item.quantityOnHand,
      item.minStockLevel,
      item.averageCost,
      item.stockValue,
      item.sellingPrice,
      item.potentialRevenue,
    ]);

    return buildCsvDocument(headers, rows);
  }

  async getSalesReport(
    query: QuerySalesReportDto,
  ): Promise<SalesReportResponse> {
    const targetStatus = query.status ?? 'confirmed';
    const dateColumn =
      targetStatus === 'draft' ? salesOrders.createdAt : salesOrders.confirmedAt;

    const conditions: SQL[] = [eq(salesOrders.status, targetStatus)];
    if (query.from) {
      conditions.push(gte(dateColumn, new Date(query.from)));
    }
    if (query.to) {
      conditions.push(lte(dateColumn, new Date(query.to)));
    }

    const orderRows = await this.dbService.db
      .select({
        salesOrderId: salesOrders.id,
        invoiceNumber: salesOrders.invoiceNumber,
        customerName: salesOrders.customerName,
        customerPhone: salesOrders.customerPhone,
        status: salesOrders.status,
        total: salesOrders.total,
        confirmedAt: salesOrders.confirmedAt,
        createdByName: users.name,
      })
      .from(salesOrders)
      .leftJoin(users, eq(salesOrders.createdBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(dateColumn), desc(salesOrders.id));

    const orderIds = orderRows.map((r) => r.salesOrderId);
    const itemsByOrder = new Map<
      string,
      Array<{ quantity: number; unitCost: string }>
    >();

    if (orderIds.length > 0) {
      const itemRows = await this.dbService.db
        .select({
          salesOrderId: salesOrderItems.salesOrderId,
          quantity: salesOrderItems.quantity,
          unitCost: salesOrderItems.unitCost,
        })
        .from(salesOrderItems)
        .where(inArray(salesOrderItems.salesOrderId, orderIds));

      for (const item of itemRows) {
        const list = itemsByOrder.get(item.salesOrderId) ?? [];
        list.push(item);
        itemsByOrder.set(item.salesOrderId, list);
      }
    }

    let summaryUnits = 0;
    let summaryRevenueCents = 0n;
    let summaryCostCents = 0n;
    let summaryProfitCents = 0n;

    const data: SalesReportRow[] = orderRows.map((row) => {
      const items = itemsByOrder.get(row.salesOrderId) ?? [];
      let totalUnits = 0;
      let costScaled4 = 0n;
      for (const item of items) {
        totalUnits += item.quantity;
        costScaled4 += BigInt(item.quantity) * parseScaled4(item.unitCost);
      }

      const revenueCents = parseCents(row.total);
      const costCents = scaled4ToCents(costScaled4);
      const profitCents = revenueCents - costCents;

      summaryUnits += totalUnits;
      summaryRevenueCents += revenueCents;
      summaryCostCents += costCents;
      summaryProfitCents += profitCents;

      return {
        salesOrderId: row.salesOrderId,
        invoiceNumber: row.invoiceNumber,
        customerName: row.customerName,
        customerPhone: row.customerPhone,
        status: row.status,
        confirmedAt: row.confirmedAt,
        createdByName: row.createdByName,
        itemCount: items.length,
        totalUnits,
        totalRevenue: formatCents(revenueCents),
        totalCost: formatCents(costCents),
        grossProfit: formatCents(profitCents),
      };
    });

    return {
      data,
      summary: {
        orderCount: data.length,
        totalUnits: summaryUnits,
        totalRevenue: formatCents(summaryRevenueCents),
        totalCost: formatCents(summaryCostCents),
        grossProfit: formatCents(summaryProfitCents),
      },
    };
  }

  buildSalesCsv(report: SalesReportResponse): string {
    const headers = [
      'Invoice Number',
      'Confirmed Date',
      'Customer Name',
      'Customer Phone',
      'Status',
      'Created By',
      'Total Units',
      'Revenue (BDT)',
      'Cost (BDT)',
      'Gross Profit (BDT)',
    ];

    const rows = report.data.map((row) => [
      row.invoiceNumber ?? '',
      row.confirmedAt ? row.confirmedAt.toISOString() : '',
      row.customerName,
      row.customerPhone ?? '',
      row.status,
      row.createdByName ?? '',
      row.totalUnits,
      row.totalRevenue,
      row.totalCost,
      row.grossProfit,
    ]);

    return buildCsvDocument(headers, rows);
  }

  async getPurchasesReport(
    query: QueryPurchasesReportDto,
  ): Promise<PurchasesReportResponse> {
    const conditions: SQL[] = [];

    if (query.status) {
      conditions.push(eq(purchaseOrders.status, query.status));
    } else {
      conditions.push(
        inArray(purchaseOrders.status, [...ACTIVE_PURCHASE_REPORT_STATUSES]),
      );
    }

    if (query.supplierId) {
      conditions.push(eq(purchaseOrders.supplierId, query.supplierId));
    }

    const effectiveDate = sql`coalesce(${purchaseOrders.orderedAt}, ${purchaseOrders.createdAt})`;
    if (query.from) {
      conditions.push(sql`${effectiveDate} >= ${new Date(query.from)}`);
    }
    if (query.to) {
      conditions.push(sql`${effectiveDate} <= ${new Date(query.to)}`);
    }

    const orderRows = await this.dbService.db
      .select({
        purchaseOrderId: purchaseOrders.id,
        number: purchaseOrders.number,
        supplierId: purchaseOrders.supplierId,
        supplierName: suppliers.name,
        status: purchaseOrders.status,
        orderedAt: purchaseOrders.orderedAt,
        createdAt: purchaseOrders.createdAt,
        createdByName: users.name,
      })
      .from(purchaseOrders)
      .innerJoin(suppliers, eq(purchaseOrders.supplierId, suppliers.id))
      .leftJoin(users, eq(purchaseOrders.createdBy, users.id))
      .where(and(...conditions))
      .orderBy(desc(effectiveDate), desc(purchaseOrders.id));

    const orderIds = orderRows.map((r) => r.purchaseOrderId);
    const itemsByOrder = new Map<
      string,
      Array<{ quantity: number; receivedQuantity: number; unitCost: string }>
    >();

    if (orderIds.length > 0) {
      const itemRows = await this.dbService.db
        .select({
          purchaseOrderId: purchaseOrderItems.purchaseOrderId,
          quantity: purchaseOrderItems.quantity,
          receivedQuantity: purchaseOrderItems.receivedQuantity,
          unitCost: purchaseOrderItems.unitCost,
        })
        .from(purchaseOrderItems)
        .where(inArray(purchaseOrderItems.purchaseOrderId, orderIds));

      for (const item of itemRows) {
        const list = itemsByOrder.get(item.purchaseOrderId) ?? [];
        list.push(item);
        itemsByOrder.set(item.purchaseOrderId, list);
      }
    }

    let summaryOrderedUnits = 0;
    let summaryReceivedUnits = 0;
    let summaryOrderedCostCents = 0n;
    let summaryReceivedCostCents = 0n;

    const data: PurchasesReportRow[] = orderRows.map((row) => {
      const items = itemsByOrder.get(row.purchaseOrderId) ?? [];
      let totalOrderedUnits = 0;
      let totalReceivedUnits = 0;
      let orderedScaled4 = 0n;
      let receivedScaled4 = 0n;

      for (const item of items) {
        const cost4 = parseScaled4(item.unitCost);
        totalOrderedUnits += item.quantity;
        totalReceivedUnits += item.receivedQuantity;
        orderedScaled4 += BigInt(item.quantity) * cost4;
        receivedScaled4 += BigInt(item.receivedQuantity) * cost4;
      }

      const orderedCents = scaled4ToCents(orderedScaled4);
      const receivedCents = scaled4ToCents(receivedScaled4);

      summaryOrderedUnits += totalOrderedUnits;
      summaryReceivedUnits += totalReceivedUnits;
      summaryOrderedCostCents += orderedCents;
      summaryReceivedCostCents += receivedCents;

      return {
        ...row,
        itemCount: items.length,
        totalOrderedUnits,
        totalReceivedUnits,
        orderedCost: formatCents(orderedCents),
        receivedCost: formatCents(receivedCents),
      };
    });

    return {
      data,
      summary: {
        orderCount: data.length,
        totalOrderedUnits: summaryOrderedUnits,
        totalReceivedUnits: summaryReceivedUnits,
        totalOrderedCost: formatCents(summaryOrderedCostCents),
        totalReceivedCost: formatCents(summaryReceivedCostCents),
      },
    };
  }

  buildPurchasesCsv(report: PurchasesReportResponse): string {
    const headers = [
      'PO Number',
      'Ordered Date',
      'Supplier',
      'Status',
      'Created By',
      'Ordered Units',
      'Received Units',
      'Ordered Cost (BDT)',
      'Received Cost (BDT)',
    ];

    const rows = report.data.map((row) => [
      row.number,
      (row.orderedAt ?? row.createdAt).toISOString(),
      row.supplierName,
      row.status,
      row.createdByName ?? '',
      row.totalOrderedUnits,
      row.totalReceivedUnits,
      row.orderedCost,
      row.receivedCost,
    ]);

    return buildCsvDocument(headers, rows);
  }

  async getDashboard(): Promise<DashboardReportResponse> {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const fromIso = thirtyDaysAgo.toISOString();

    const [
      stockValueReport,
      lowStockRows,
      sales30,
      purchases30,
      openPoRows,
      recentMovements,
      soldItems30,
    ] = await Promise.all([
      this.getStockValue({}),
      this.queryLowStockRows(),
      this.getSalesReport({ from: fromIso, status: 'confirmed' }),
      this.getPurchasesReport({ from: fromIso }),
      this.dbService.db
        .select({ id: purchaseOrders.id })
        .from(purchaseOrders)
        .where(inArray(purchaseOrders.status, ['ordered', 'partly_received'])),
      this.dbService.db
        .select({
          id: stockMovements.id,
          productId: stockMovements.productId,
          productSku: products.sku,
          productName: products.name,
          productUnit: products.unit,
          type: stockMovements.type,
          quantity: stockMovements.quantity,
          quantityAfter: stockMovements.quantityAfter,
          reason: stockMovements.reason,
          userName: users.name,
          createdAt: stockMovements.createdAt,
        })
        .from(stockMovements)
        .innerJoin(products, eq(stockMovements.productId, products.id))
        .leftJoin(users, eq(stockMovements.userId, users.id))
        .orderBy(desc(stockMovements.createdAt), desc(stockMovements.id))
        .limit(10),
      this.dbService.db
        .select({
          salesOrderId: salesOrderItems.salesOrderId,
          productId: salesOrderItems.productId,
          sku: products.sku,
          name: products.name,
          unit: products.unit,
          quantity: salesOrderItems.quantity,
          unitPrice: salesOrderItems.unitPrice,
          unitCost: salesOrderItems.unitCost,
        })
        .from(salesOrderItems)
        .innerJoin(
          salesOrders,
          eq(salesOrderItems.salesOrderId, salesOrders.id),
        )
        .innerJoin(products, eq(salesOrderItems.productId, products.id))
        .where(
          and(
            eq(salesOrders.status, 'confirmed'),
            gte(salesOrders.confirmedAt, thirtyDaysAgo),
          ),
        ),
    ]);

    const outOfStockCount = lowStockRows.filter(
      (item) => item.status === 'out',
    ).length;
    const lowOnlyCount = lowStockRows.length - outOfStockCount;
    const healthyCount = Math.max(
      0,
      stockValueReport.summary.productCount - lowStockRows.length,
    );

    // 14-day sales vs purchases daily activity series
    const todayUtc = new Date();
    todayUtc.setUTCHours(0, 0, 0, 0);
    const dailyMap = new Map<
      string,
      { salesCents: bigint; profitCents: bigint; purchasesCents: bigint }
    >();
    const orderedDates: string[] = [];
    for (let offset = 13; offset >= 0; offset--) {
      const day = new Date(todayUtc.getTime() - offset * 24 * 60 * 60 * 1000);
      const key = day.toISOString().slice(0, 10);
      orderedDates.push(key);
      dailyMap.set(key, { salesCents: 0n, profitCents: 0n, purchasesCents: 0n });
    }

    for (const row of sales30.data) {
      if (!row.confirmedAt) continue;
      const key = row.confirmedAt.toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.salesCents += parseCents(row.totalRevenue);
        bucket.profitCents += parseCents(row.grossProfit);
      }
    }

    for (const row of purchases30.data) {
      const effective = row.orderedAt ?? row.createdAt;
      const key = effective.toISOString().slice(0, 10);
      const bucket = dailyMap.get(key);
      if (bucket) {
        bucket.purchasesCents += parseCents(row.orderedCost);
      }
    }

    const dailyActivity = orderedDates.map((date) => {
      const bucket = dailyMap.get(date)!;
      return {
        date,
        salesRevenue: Number(bucket.salesCents) / 100,
        grossProfit: Number(bucket.profitCents) / 100,
        purchasesCost: Number(bucket.purchasesCents) / 100,
      };
    });

    // Top selling products from confirmed sales in the last 30 days
    const topSellingMap = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        unit: string;
        unitsSold: number;
        orderIds: Set<string>;
        revenueCents: bigint;
        costScaled4: bigint;
      }
    >();

    for (const row of soldItems30) {
      const qtyBig = BigInt(row.quantity);
      const lineRevenueCents = qtyBig * parseCents(row.unitPrice);
      const lineCostScaled4 = qtyBig * parseScaled4(row.unitCost);
      const existing = topSellingMap.get(row.productId);
      if (existing) {
        existing.unitsSold += row.quantity;
        existing.orderIds.add(row.salesOrderId);
        existing.revenueCents += lineRevenueCents;
        existing.costScaled4 += lineCostScaled4;
      } else {
        topSellingMap.set(row.productId, {
          productId: row.productId,
          sku: row.sku,
          name: row.name,
          unit: row.unit,
          unitsSold: row.quantity,
          orderIds: new Set([row.salesOrderId]),
          revenueCents: lineRevenueCents,
          costScaled4: lineCostScaled4,
        });
      }
    }

    const topSellingProducts = Array.from(topSellingMap.values())
      .sort((a, b) => {
        if (a.unitsSold !== b.unitsSold) {
          return b.unitsSold - a.unitsSold;
        }
        if (a.revenueCents !== b.revenueCents) {
          return b.revenueCents > a.revenueCents ? 1 : -1;
        }
        return a.name.localeCompare(b.name);
      })
      .slice(0, 6)
      .map((item) => {
        const profitCents = item.revenueCents - scaled4ToCents(item.costScaled4);
        return {
          productId: item.productId,
          sku: item.sku,
          name: item.name,
          unit: item.unit,
          unitsSold: item.unitsSold,
          orderCount: item.orderIds.size,
          revenue: Number(item.revenueCents) / 100,
          grossProfit: Number(profitCents) / 100,
        };
      });

    const topProductsByValue = stockValueReport.data.slice(0, 6).map((item) => ({
      productId: item.productId,
      sku: item.sku,
      name: item.name,
      unit: item.unit,
      quantityOnHand: item.quantityOnHand,
      stockValue: Number(parseCents(item.stockValue)) / 100,
      potentialRevenue: Number(parseCents(item.potentialRevenue)) / 100,
    }));

    return {
      kpis: {
        totalProducts: stockValueReport.summary.productCount,
        totalUnitsOnHand: stockValueReport.summary.totalUnits,
        totalStockValue: stockValueReport.summary.totalStockValue,
        lowStockCount: lowStockRows.length,
        outOfStockCount,
        openPurchaseOrdersCount: openPoRows.length,
        salesLast30Days: {
          orderCount: sales30.summary.orderCount,
          totalRevenue: sales30.summary.totalRevenue,
          totalCost: sales30.summary.totalCost,
          grossProfit: sales30.summary.grossProfit,
        },
        purchasesLast30Days: {
          orderCount: purchases30.summary.orderCount,
          totalOrderedCost: purchases30.summary.totalOrderedCost,
          totalReceivedCost: purchases30.summary.totalReceivedCost,
        },
      },
      lowStockItems: lowStockRows.slice(0, 10),
      recentMovements,
      charts: {
        dailyActivity,
        topSellingProducts,
        stockHealth: {
          healthy: healthyCount,
          low: lowOnlyCount,
          out: outOfStockCount,
        },
        topProductsByValue,
      },
    };
  }

  private async queryLowStockRows(): Promise<LowStockItemWithCost[]> {
    const rows = await this.dbService.db
      .select({
        productId: products.id,
        sku: products.sku,
        name: products.name,
        categoryId: products.categoryId,
        categoryName: categories.name,
        unit: products.unit,
        quantityOnHand: products.quantityOnHand,
        minStockLevel: products.minStockLevel,
        averageCost: products.averageCost,
      })
      .from(products)
      .innerJoin(categories, eq(products.categoryId, categories.id))
      .where(
        and(
          isNull(products.archivedAt),
          lte(products.quantityOnHand, products.minStockLevel),
        ),
      )
      .orderBy(
        asc(products.quantityOnHand),
        desc(sql`${products.minStockLevel} - ${products.quantityOnHand}`),
        asc(products.name),
      );

    return rows.map((row) => ({
      ...row,
      deficit: Math.max(0, row.minStockLevel - row.quantityOnHand),
      status: row.quantityOnHand === 0 ? 'out' : 'low',
    }));
  }
}
