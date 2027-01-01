import {
  calculateSalesLineTotal,
  calculateSalesOrderTotal,
  canTransitionSalesOrderStatus,
  formatInvoiceNumber,
  serializeSalesOrderDetailForRole,
} from './sales-order.util';
import type { SalesOrderDetailWithCost } from './sales.types';

describe('sales-order.util', () => {
  describe('invoice number formatting', () => {
    it('formats sequential invoice numbers with 6-digit zero padding', () => {
      expect(formatInvoiceNumber(2026, 1)).toBe('INV-2026-000001');
      expect(formatInvoiceNumber(2026, 42)).toBe('INV-2026-000042');
      expect(formatInvoiceNumber(2026, 1000005)).toBe('INV-2026-1000005');
    });
  });

  describe('monetary calculations', () => {
    it('calculates exact line and order totals without floating-point errors', () => {
      expect(calculateSalesLineTotal(3, '0.10')).toBe('0.30');
      expect(calculateSalesLineTotal(4, 199.99)).toBe('799.96');
      expect(
        calculateSalesOrderTotal([
          { quantity: 3, unitPrice: '0.10' },
          { quantity: 2, unitPrice: '250.55' },
        ]),
      ).toBe('501.40');
    });
  });

  describe('status transitions', () => {
    it('enforces the sales order state machine', () => {
      expect(canTransitionSalesOrderStatus('draft', 'confirmed')).toBe(true);
      expect(canTransitionSalesOrderStatus('confirmed', 'confirmed')).toBe(
        false,
      );
      expect(canTransitionSalesOrderStatus('cancelled', 'confirmed')).toBe(
        false,
      );

      expect(canTransitionSalesOrderStatus('draft', 'cancelled')).toBe(true);
      expect(canTransitionSalesOrderStatus('confirmed', 'cancelled')).toBe(
        true,
      );
      expect(canTransitionSalesOrderStatus('cancelled', 'cancelled')).toBe(
        false,
      );
    });
  });

  describe('role-based cost stripping', () => {
    const now = new Date();
    const detail: SalesOrderDetailWithCost = {
      id: 'so-1',
      invoiceNumber: 'INV-2026-000001',
      customerName: 'Walk-in Customer',
      customerPhone: '01700000000',
      status: 'confirmed',
      total: '600.00',
      createdBy: 'usr-1',
      createdByName: 'Staff',
      confirmedAt: now,
      cancelledAt: null,
      createdAt: now,
      updatedAt: now,
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          productSku: 'SKU-1',
          productName: 'Notebook',
          productUnit: 'piece',
          productArchivedAt: null,
          quantity: 2,
          unitPrice: '300.00',
          unitCost: '150.0000',
          lineTotal: '600.00',
        },
      ],
    };

    it('keeps unitCost for Admin and Manager', () => {
      expect(
        'unitCost' in
          serializeSalesOrderDetailForRole(detail, 'admin').items[0],
      ).toBe(true);
      expect(
        'unitCost' in
          serializeSalesOrderDetailForRole(detail, 'manager').items[0],
      ).toBe(true);
    });

    it('strips unitCost for Staff', () => {
      const staffView = serializeSalesOrderDetailForRole(detail, 'staff');
      expect('unitCost' in staffView.items[0]).toBe(false);
      expect(staffView.items[0].unitPrice).toBe('300.00');
      expect(staffView.total).toBe('600.00');
    });
  });
});
