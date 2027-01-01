import {
  buildDemoUsers,
  DEMO_PRODUCTS,
  DEMO_PURCHASE_ORDERS,
  DEMO_SALES_ORDERS,
  formatDemoInvoiceNumber,
  simulateDemoLedger,
} from './demo-data';

describe('demo-data ledger simulation', () => {
  it('reconciles every product quantity with the exact sum of its movements and keeps stock non-negative', () => {
    const { productStates, movements } = simulateDemoLedger();

    const sumsBySku = new Map<string, number>();
    for (const movement of movements) {
      expect(movement.quantity).not.toBe(0);
      expect(movement.quantityAfter).toBeGreaterThanOrEqual(0);
      sumsBySku.set(
        movement.sku,
        (sumsBySku.get(movement.sku) ?? 0) + movement.quantity,
      );
    }

    for (const product of DEMO_PRODUCTS) {
      const state = productStates.get(product.sku);
      expect(state).toBeDefined();
      expect(state!.quantityOnHand).toBeGreaterThanOrEqual(0);
      expect(state!.quantityOnHand).toBe(sumsBySku.get(product.sku) ?? 0);
    }
  });

  it('produces healthy, low-stock, out-of-stock, and archived demo products', () => {
    const { productStates } = simulateDemoLedger();

    const activeProducts = DEMO_PRODUCTS.filter((p) => !p.archived);
    const archivedProducts = DEMO_PRODUCTS.filter((p) => p.archived);

    const inStock = activeProducts.filter(
      (p) => productStates.get(p.sku)!.quantityOnHand > p.minStockLevel,
    );
    const lowStock = activeProducts.filter((p) => {
      const qty = productStates.get(p.sku)!.quantityOnHand;
      return qty > 0 && qty <= p.minStockLevel;
    });
    const outOfStock = activeProducts.filter(
      (p) => productStates.get(p.sku)!.quantityOnHand === 0,
    );

    expect(inStock.length).toBeGreaterThanOrEqual(4);
    expect(lowStock.length).toBeGreaterThanOrEqual(2);
    expect(outOfStock.length).toBeGreaterThanOrEqual(1);
    expect(archivedProducts.length).toBe(1);
  });

  it('includes purchase orders and sales orders across all key workflow states', () => {
    const poStatuses = new Set(DEMO_PURCHASE_ORDERS.map((po) => po.status));
    expect(poStatuses.has('draft')).toBe(true);
    expect(poStatuses.has('ordered')).toBe(true);
    expect(poStatuses.has('partly_received')).toBe(true);
    expect(poStatuses.has('received')).toBe(true);

    const soStatuses = new Set(DEMO_SALES_ORDERS.map((so) => so.status));
    expect(soStatuses.has('draft')).toBe(true);
    expect(soStatuses.has('confirmed')).toBe(true);
    expect(soStatuses.has('cancelled')).toBe(true);
  });

  it('builds three distinct role users and formats invoice numbers correctly', () => {
    const users = buildDemoUsers({});
    expect(users.map((u) => u.role)).toEqual(['admin', 'manager', 'staff']);
    expect(formatDemoInvoiceNumber(2026, 1)).toBe('INV-2026-000001');
  });
});
