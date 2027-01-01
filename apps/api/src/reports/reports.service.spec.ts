import type { DbService } from '../db/db.service';
import { ReportsService } from './reports.service';

describe('ReportsService.getDashboard topSellingProducts', () => {
  it('aggregates confirmed sales across orders, sorts by units sold then revenue, computes gross profit, and caps at 6', async () => {
    const soldItems = [
      {
        salesOrderId: 'so-1',
        productId: 'p-1',
        sku: 'SKU-1',
        name: 'Mouse',
        unit: 'piece',
        quantity: 4,
        unitPrice: '500.00',
        unitCost: '300.0000',
      },
      {
        salesOrderId: 'so-2',
        productId: 'p-1',
        sku: 'SKU-1',
        name: 'Mouse',
        unit: 'piece',
        quantity: 6,
        unitPrice: '500.00',
        unitCost: '300.0000',
      },
      {
        salesOrderId: 'so-2',
        productId: 'p-2',
        sku: 'SKU-2',
        name: 'Keyboard',
        unit: 'piece',
        quantity: 10,
        unitPrice: '1200.00',
        unitCost: '800.0000',
      },
      {
        salesOrderId: 'so-3',
        productId: 'p-3',
        sku: 'SKU-3',
        name: 'Cable',
        unit: 'piece',
        quantity: 15,
        unitPrice: '100.00',
        unitCost: '40.0000',
      },
      ...['p-4', 'p-5', 'p-6', 'p-7'].map((id, idx) => ({
        salesOrderId: 'so-4',
        productId: id,
        sku: `SKU-${idx + 4}`,
        name: `Extra ${idx + 4}`,
        unit: 'piece',
        quantity: 3 - Math.min(2, idx),
        unitPrice: '200.00',
        unitCost: '100.0000',
      })),
    ];

    let selectCount = 0;
    const dbService = {
      db: {
        select: jest.fn(() => {
          selectCount += 1;
          if (selectCount === 1) {
            // openPoRows
            return {
              from: () => ({
                where: jest.fn().mockResolvedValue([]),
              }),
            };
          }
          if (selectCount === 2) {
            // recentMovements
            return {
              from: () => ({
                innerJoin: () => ({
                  leftJoin: () => ({
                    orderBy: () => ({
                      limit: jest.fn().mockResolvedValue([]),
                    }),
                  }),
                }),
              }),
            };
          }
          // soldItems30
          return {
            from: () => ({
              innerJoin: () => ({
                innerJoin: () => ({
                  where: jest.fn().mockResolvedValue(soldItems),
                }),
              }),
            }),
          };
        }),
      },
    } as unknown as DbService;

    const service = new ReportsService(dbService);
    jest.spyOn(service, 'getStockValue').mockResolvedValue({
      data: [],
      summary: {
        productCount: 0,
        totalUnits: 0,
        totalStockValue: '0.00',
        totalPotentialRevenue: '0.00',
      },
    });
    jest
      .spyOn(
        service as unknown as { queryLowStockRows: () => Promise<unknown[]> },
        'queryLowStockRows',
      )
      .mockResolvedValue([]);
    jest.spyOn(service, 'getSalesReport').mockResolvedValue({
      data: [],
      summary: {
        orderCount: 0,
        totalUnits: 0,
        totalRevenue: '0.00',
        totalCost: '0.00',
        grossProfit: '0.00',
      },
    });
    jest.spyOn(service, 'getPurchasesReport').mockResolvedValue({
      data: [],
      summary: {
        orderCount: 0,
        totalOrderedUnits: 0,
        totalReceivedUnits: 0,
        totalOrderedCost: '0.00',
        totalReceivedCost: '0.00',
      },
    });

    const dashboard = await service.getDashboard();
    const top = dashboard.charts.topSellingProducts;

    expect(top).toHaveLength(6);
    // #1: Cable (15 units)
    expect(top[0]).toEqual({
      productId: 'p-3',
      sku: 'SKU-3',
      name: 'Cable',
      unit: 'piece',
      unitsSold: 15,
      orderCount: 1,
      revenue: 1500,
      grossProfit: 900,
    });
    // #2: Keyboard (10 units, BDT 12,000 beats Mouse's 10 units @ BDT 5,000)
    expect(top[1]).toEqual({
      productId: 'p-2',
      sku: 'SKU-2',
      name: 'Keyboard',
      unit: 'piece',
      unitsSold: 10,
      orderCount: 1,
      revenue: 12000,
      grossProfit: 4000,
    });
    // #3: Mouse (4 + 6 = 10 units across 2 distinct orders)
    expect(top[2]).toEqual({
      productId: 'p-1',
      sku: 'SKU-1',
      name: 'Mouse',
      unit: 'piece',
      unitsSold: 10,
      orderCount: 2,
      revenue: 5000,
      grossProfit: 2000,
    });
  });
});
