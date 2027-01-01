import {
  calculateLineTotal,
  calculateOrderTotal,
  canTransitionPurchaseOrderStatus,
  determinePostReceiptStatus,
  formatPurchaseOrderNumber,
  parsePurchaseOrderSequence,
  serializePurchaseOrderDetailForRole,
  serializePurchaseOrderListItemForRole,
} from './purchase-order.util';
import type {
  PurchaseOrderDetailWithCost,
  PurchaseOrderListItemWithCost,
} from './purchases.types';

describe('purchase-order.util', () => {
  describe('PO number formatting & parsing', () => {
    it('formats sequential PO numbers with 6-digit padding', () => {
      expect(formatPurchaseOrderNumber(2026, 1)).toBe('PO-2026-000001');
      expect(formatPurchaseOrderNumber(2026, 42)).toBe('PO-2026-000042');
      expect(formatPurchaseOrderNumber(2026, 1234567)).toBe('PO-2026-1234567');
    });

    it('parses matching year sequences and ignores mismatched prefixes', () => {
      expect(parsePurchaseOrderSequence('PO-2026-000019', 2026)).toBe(19);
      expect(parsePurchaseOrderSequence('PO-2025-000019', 2026)).toBe(0);
      expect(parsePurchaseOrderSequence('INVALID', 2026)).toBe(0);
    });
  });

  describe('cost calculations', () => {
    it('calculates exact line totals and order totals without floating-point drift', () => {
      expect(calculateLineTotal(3, '0.1000')).toBe('0.30');
      expect(calculateLineTotal(7, '12.3456')).toBe('86.42');
      expect(
        calculateOrderTotal([
          { quantity: 10, unitCost: '125.5000' },
          { quantity: 3, unitCost: '33.3333' },
        ]),
      ).toBe('1355.00');
    });
  });

  describe('status transitions and post-receipt state', () => {
    it('enforces the purchase order state machine', () => {
      expect(canTransitionPurchaseOrderStatus('draft', 'ordered')).toBe(true);
      expect(canTransitionPurchaseOrderStatus('ordered', 'ordered')).toBe(
        false,
      );

      expect(canTransitionPurchaseOrderStatus('draft', 'cancelled')).toBe(true);
      expect(canTransitionPurchaseOrderStatus('ordered', 'cancelled')).toBe(
        true,
      );
      expect(
        canTransitionPurchaseOrderStatus('partly_received', 'cancelled'),
      ).toBe(false);
      expect(canTransitionPurchaseOrderStatus('received', 'cancelled')).toBe(
        false,
      );

      expect(canTransitionPurchaseOrderStatus('partly_received', 'closed')).toBe(
        true,
      );
      expect(canTransitionPurchaseOrderStatus('ordered', 'closed')).toBe(false);
      expect(canTransitionPurchaseOrderStatus('received', 'closed')).toBe(
        false,
      );
    });

    it('computes partly_received vs received from line items', () => {
      expect(
        determinePostReceiptStatus([
          { quantity: 10, receivedQuantity: 6 },
          { quantity: 5, receivedQuantity: 5 },
        ]),
      ).toBe('partly_received');

      expect(
        determinePostReceiptStatus([
          { quantity: 10, receivedQuantity: 10 },
          { quantity: 5, receivedQuantity: 5 },
        ]),
      ).toBe('received');
    });
  });

  describe('role-based cost stripping', () => {
    const now = new Date();
    const listItem: PurchaseOrderListItemWithCost = {
      id: 'po-1',
      number: 'PO-2026-000001',
      supplierId: 'sup-1',
      supplierName: 'Acme Supply',
      status: 'ordered',
      createdBy: 'usr-1',
      createdByName: 'Manager',
      orderedAt: now,
      createdAt: now,
      updatedAt: now,
      itemCount: 1,
      totalQuantity: 10,
      receivedQuantity: 0,
      totalCost: '1500.00',
    };

    const detail: PurchaseOrderDetailWithCost = {
      id: 'po-1',
      number: 'PO-2026-000001',
      supplierId: 'sup-1',
      supplierName: 'Acme Supply',
      supplierContactPerson: 'Jane',
      supplierPhone: '01700000000',
      supplierEmail: 'jane@acme.test',
      status: 'ordered',
      createdBy: 'usr-1',
      createdByName: 'Manager',
      orderedAt: now,
      createdAt: now,
      updatedAt: now,
      totalCost: '1500.00',
      items: [
        {
          id: 'item-1',
          productId: 'prod-1',
          productSku: 'SKU-1',
          productName: 'Widget',
          productUnit: 'piece',
          productArchivedAt: null,
          quantity: 10,
          receivedQuantity: 0,
          remainingQuantity: 10,
          unitCost: '150.0000',
          lineTotal: '1500.00',
        },
      ],
      receipts: [],
    };

    it('keeps cost fields for Admin and Manager', () => {
      expect(
        'totalCost' in serializePurchaseOrderListItemForRole(listItem, 'admin'),
      ).toBe(true);
      expect(
        'totalCost' in
          serializePurchaseOrderListItemForRole(listItem, 'manager'),
      ).toBe(true);

      const managerDetail = serializePurchaseOrderDetailForRole(
        detail,
        'manager',
      );
      expect('totalCost' in managerDetail).toBe(true);
      expect('unitCost' in managerDetail.items[0]).toBe(true);
      expect('lineTotal' in managerDetail.items[0]).toBe(true);
    });

    it('removes all cost fields for Staff', () => {
      const staffList = serializePurchaseOrderListItemForRole(
        listItem,
        'staff',
      );
      expect('totalCost' in staffList).toBe(false);

      const staffDetail = serializePurchaseOrderDetailForRole(detail, 'staff');
      expect('totalCost' in staffDetail).toBe(false);
      expect('unitCost' in staffDetail.items[0]).toBe(false);
      expect('lineTotal' in staffDetail.items[0]).toBe(false);
    });
  });
});
