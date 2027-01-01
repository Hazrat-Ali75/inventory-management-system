import { calculateWeightedAverageCost } from '../stock/stock-cost.util';
import type {
  PurchaseOrderStatus,
  SalesOrderStatus,
  StockMovementType,
  UserRole,
} from './schema';

export interface DemoUserSpec {
  key: 'admin' | 'manager' | 'staff';
  name: string;
  email: string;
  password: string;
  role: UserRole;
}

export interface DemoSupplierSpec {
  key: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
}

export interface DemoProductSpec {
  sku: string;
  name: string;
  category: string;
  unit: string;
  sellingPrice: string;
  minStockLevel: number;
  archived?: boolean;
  suppliers: Array<{ supplierKey: string; lastUnitCost: string }>;
}

export interface DemoLedgerEntry {
  sku: string;
  type: StockMovementType;
  quantity: number;
  unitCost?: number;
  referenceType: string | null;
  referenceKey: string | null;
  reason: string;
  actorKey: 'admin' | 'manager' | 'staff';
  daysAgo: number;
}

export interface DemoPurchaseOrderSpec {
  key: string;
  number: string;
  supplierKey: string;
  status: PurchaseOrderStatus;
  createdByKey: 'admin' | 'manager';
  daysAgo: number;
  orderedDaysAgo: number | null;
  items: Array<{
    sku: string;
    quantity: number;
    receivedQuantity: number;
    unitCost: string;
  }>;
  receipts: Array<{
    idempotencyKey: string;
    receivedByKey: 'admin' | 'manager' | 'staff';
    daysAgo: number;
    lines: Array<{ sku: string; quantity: number; unitCost: number }>;
  }>;
}

export interface DemoSalesOrderSpec {
  key: string;
  invoiceSequence: number | null;
  customerName: string;
  customerPhone: string;
  status: SalesOrderStatus;
  createdByKey: 'admin' | 'manager' | 'staff';
  daysAgo: number;
  confirmedDaysAgo: number | null;
  cancelledDaysAgo: number | null;
  items: Array<{
    sku: string;
    quantity: number;
    unitPrice: string;
  }>;
}

export interface SimulatedProductState {
  sku: string;
  quantityOnHand: number;
  averageCost: string;
}

export interface SimulatedMovement {
  sku: string;
  type: StockMovementType;
  quantity: number;
  quantityAfter: number;
  unitCostSnapshot: string;
  referenceType: string | null;
  referenceKey: string | null;
  reason: string;
  actorKey: 'admin' | 'manager' | 'staff';
  daysAgo: number;
}

export const DEMO_CATEGORIES = [
  'General',
  'Electronics',
  'Office Supplies',
  'Packaging',
  'Networking',
  'Accessories',
] as const;

export const DEMO_SUPPLIERS: DemoSupplierSpec[] = [
  {
    key: 'dhaka-tech',
    name: 'Dhaka Tech Distributors',
    contactPerson: 'Kamrul Islam',
    phone: '+8801711-223344',
    email: 'sales@dhakatech.example',
    address: '42 Motijheel C/A, Dhaka 1000',
  },
  {
    key: 'bengal-office',
    name: 'Bengal Office Mart',
    contactPerson: 'Farhana Akter',
    phone: '+8801812-334455',
    email: 'orders@bengaloffice.example',
    address: 'House 18, Road 23, Gulshan 1, Dhaka 1212',
  },
  {
    key: 'ctg-pack',
    name: 'Chattogram Pack & Box',
    contactPerson: 'Mahmudul Haque',
    phone: '+8801913-445566',
    email: 'supply@ctgpack.example',
    address: '89 Agrabad Commercial Area, Chattogram 4100',
  },
  {
    key: 'sylhet-net',
    name: 'Sylhet Net Systems',
    contactPerson: 'Arifur Rahman',
    phone: '+8801614-556677',
    email: 'info@sylhetnet.example',
    address: '12 Zindabazar Main Road, Sylhet 3100',
  },
];

export const DEMO_PRODUCTS: DemoProductSpec[] = [
  {
    sku: 'ELC-1001',
    name: 'Wireless Optical Mouse',
    category: 'Electronics',
    unit: 'piece',
    sellingPrice: '850.00',
    minStockLevel: 10,
    suppliers: [{ supplierKey: 'dhaka-tech', lastUnitCost: '520.0000' }],
  },
  {
    sku: 'ELC-1002',
    name: 'Mechanical Keyboard TKL',
    category: 'Electronics',
    unit: 'piece',
    sellingPrice: '3200.00',
    minStockLevel: 5,
    suppliers: [{ supplierKey: 'dhaka-tech', lastUnitCost: '2150.0000' }],
  },
  {
    sku: 'OFF-2001',
    name: 'A4 Printing Paper 80gsm',
    category: 'Office Supplies',
    unit: 'ream',
    sellingPrice: '580.00',
    minStockLevel: 15,
    suppliers: [{ supplierKey: 'bengal-office', lastUnitCost: '410.0000' }],
  },
  {
    sku: 'OFF-2002',
    name: 'Laser Printer Toner Cartridge',
    category: 'Office Supplies',
    unit: 'piece',
    sellingPrice: '2400.00',
    minStockLevel: 6,
    suppliers: [{ supplierKey: 'bengal-office', lastUnitCost: '1650.0000' }],
  },
  {
    sku: 'PKG-3001',
    name: 'Corrugated Shipping Box Medium',
    category: 'Packaging',
    unit: 'box',
    sellingPrice: '45.00',
    minStockLevel: 50,
    suppliers: [{ supplierKey: 'ctg-pack', lastUnitCost: '24.0000' }],
  },
  {
    sku: 'PKG-3002',
    name: 'Heavy-Duty Packing Tape 48mm',
    category: 'Packaging',
    unit: 'roll',
    sellingPrice: '95.00',
    minStockLevel: 20,
    suppliers: [{ supplierKey: 'ctg-pack', lastUnitCost: '52.0000' }],
  },
  {
    sku: 'NET-4001',
    name: 'Dual-Band Wi-Fi 6 Router',
    category: 'Networking',
    unit: 'piece',
    sellingPrice: '4600.00',
    minStockLevel: 4,
    suppliers: [{ supplierKey: 'sylhet-net', lastUnitCost: '3300.0000' }],
  },
  {
    sku: 'NET-4002',
    name: 'Cat6 Patch Cable 5m',
    category: 'Networking',
    unit: 'piece',
    sellingPrice: '220.00',
    minStockLevel: 15,
    suppliers: [{ supplierKey: 'sylhet-net', lastUnitCost: '115.0000' }],
  },
  {
    sku: 'ACC-5001',
    name: 'USB-C 65W Fast Charger',
    category: 'Accessories',
    unit: 'piece',
    sellingPrice: '1650.00',
    minStockLevel: 8,
    suppliers: [{ supplierKey: 'dhaka-tech', lastUnitCost: '1050.0000' }],
  },
  {
    sku: 'ACC-5002',
    name: 'Aluminum Laptop Stand',
    category: 'Accessories',
    unit: 'piece',
    sellingPrice: '1950.00',
    minStockLevel: 5,
    suppliers: [{ supplierKey: 'dhaka-tech', lastUnitCost: '1250.0000' }],
  },
  {
    sku: 'ELC-0900',
    name: 'Legacy VGA Adapter',
    category: 'Electronics',
    unit: 'piece',
    sellingPrice: '350.00',
    minStockLevel: 0,
    archived: true,
    suppliers: [{ supplierKey: 'dhaka-tech', lastUnitCost: '180.0000' }],
  },
];

export const DEMO_PURCHASE_ORDERS: DemoPurchaseOrderSpec[] = [
  {
    key: 'po-1',
    number: 'PO-DEMO-0001',
    supplierKey: 'dhaka-tech',
    status: 'received',
    createdByKey: 'admin',
    daysAgo: 12,
    orderedDaysAgo: 12,
    items: [
      { sku: 'ELC-1001', quantity: 20, receivedQuantity: 20, unitCost: '520.0000' },
      { sku: 'ELC-1002', quantity: 10, receivedQuantity: 10, unitCost: '2150.0000' },
      { sku: 'ACC-5001', quantity: 15, receivedQuantity: 15, unitCost: '1050.0000' },
    ],
    receipts: [
      {
        idempotencyKey: 'demo-rcpt-po-0001-full',
        receivedByKey: 'staff',
        daysAgo: 10,
        lines: [
          { sku: 'ELC-1001', quantity: 20, unitCost: 520 },
          { sku: 'ELC-1002', quantity: 10, unitCost: 2150 },
          { sku: 'ACC-5001', quantity: 15, unitCost: 1050 },
        ],
      },
    ],
  },
  {
    key: 'po-2',
    number: 'PO-DEMO-0002',
    supplierKey: 'bengal-office',
    status: 'partly_received',
    createdByKey: 'manager',
    daysAgo: 8,
    orderedDaysAgo: 8,
    items: [
      { sku: 'OFF-2001', quantity: 30, receivedQuantity: 20, unitCost: '410.0000' },
      { sku: 'OFF-2002', quantity: 10, receivedQuantity: 6, unitCost: '1650.0000' },
    ],
    receipts: [
      {
        idempotencyKey: 'demo-rcpt-po-0002-part1',
        receivedByKey: 'staff',
        daysAgo: 6,
        lines: [
          { sku: 'OFF-2001', quantity: 20, unitCost: 410 },
          { sku: 'OFF-2002', quantity: 6, unitCost: 1650 },
        ],
      },
    ],
  },
  {
    key: 'po-3',
    number: 'PO-DEMO-0003',
    supplierKey: 'sylhet-net',
    status: 'ordered',
    createdByKey: 'manager',
    daysAgo: 3,
    orderedDaysAgo: 3,
    items: [
      { sku: 'NET-4001', quantity: 8, receivedQuantity: 0, unitCost: '3300.0000' },
      { sku: 'NET-4002', quantity: 25, receivedQuantity: 0, unitCost: '115.0000' },
    ],
    receipts: [],
  },
  {
    key: 'po-4',
    number: 'PO-DEMO-0004',
    supplierKey: 'ctg-pack',
    status: 'draft',
    createdByKey: 'admin',
    daysAgo: 1,
    orderedDaysAgo: null,
    items: [
      { sku: 'PKG-3001', quantity: 100, receivedQuantity: 0, unitCost: '24.0000' },
      { sku: 'PKG-3002', quantity: 40, receivedQuantity: 0, unitCost: '52.0000' },
    ],
    receipts: [],
  },
];

export const DEMO_SALES_ORDERS: DemoSalesOrderSpec[] = [
  {
    key: 'so-1',
    invoiceSequence: 1,
    customerName: 'Rahim Electronics',
    customerPhone: '+8801715-889900',
    status: 'confirmed',
    createdByKey: 'staff',
    daysAgo: 5,
    confirmedDaysAgo: 5,
    cancelledDaysAgo: null,
    items: [
      { sku: 'ELC-1001', quantity: 6, unitPrice: '850.00' },
      { sku: 'ELC-1002', quantity: 2, unitPrice: '3200.00' },
      { sku: 'ACC-5001', quantity: 3, unitPrice: '1650.00' },
    ],
  },
  {
    key: 'so-2',
    invoiceSequence: 2,
    customerName: 'Greenline Offices Ltd',
    customerPhone: '+8801819-776655',
    status: 'confirmed',
    createdByKey: 'manager',
    daysAgo: 4,
    confirmedDaysAgo: 4,
    cancelledDaysAgo: null,
    items: [
      { sku: 'OFF-2001', quantity: 10, unitPrice: '580.00' },
      { sku: 'OFF-2002', quantity: 3, unitPrice: '2400.00' },
      { sku: 'NET-4002', quantity: 8, unitPrice: '220.00' },
    ],
  },
  {
    key: 'so-3',
    invoiceSequence: 3,
    customerName: 'Metro Traders',
    customerPhone: '+8801911-665544',
    status: 'cancelled',
    createdByKey: 'staff',
    daysAgo: 3,
    confirmedDaysAgo: 3,
    cancelledDaysAgo: 2,
    items: [
      { sku: 'NET-4001', quantity: 2, unitPrice: '4600.00' },
      { sku: 'ELC-1001', quantity: 4, unitPrice: '850.00' },
    ],
  },
  {
    key: 'so-4',
    invoiceSequence: null,
    customerName: 'Padma Solutions',
    customerPhone: '+8801755-112233',
    status: 'draft',
    createdByKey: 'staff',
    daysAgo: 1,
    confirmedDaysAgo: null,
    cancelledDaysAgo: null,
    items: [
      { sku: 'ELC-1001', quantity: 3, unitPrice: '850.00' },
      { sku: 'OFF-2001', quantity: 5, unitPrice: '580.00' },
    ],
  },
];

export const DEMO_MANUAL_MOVEMENTS: DemoLedgerEntry[] = [
  {
    sku: 'ELC-1001',
    type: 'manual_in',
    quantity: 10,
    unitCost: 500,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'ELC-1002',
    type: 'manual_in',
    quantity: 4,
    unitCost: 2100,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'OFF-2001',
    type: 'manual_in',
    quantity: 30,
    unitCost: 400,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'OFF-2002',
    type: 'manual_in',
    quantity: 1,
    unitCost: 1620,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'PKG-3001',
    type: 'manual_in',
    quantity: 120,
    unitCost: 24,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'PKG-3002',
    type: 'manual_in',
    quantity: 15,
    unitCost: 52,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'NET-4001',
    type: 'manual_in',
    quantity: 9,
    unitCost: 3280,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'NET-4002',
    type: 'manual_in',
    quantity: 18,
    unitCost: 112,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'ACC-5001',
    type: 'manual_in',
    quantity: 6,
    unitCost: 1020,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'ELC-0900',
    type: 'manual_in',
    quantity: 5,
    unitCost: 180,
    referenceType: null,
    referenceKey: null,
    reason: 'opening balance',
    actorKey: 'admin',
    daysAgo: 15,
  },
  {
    sku: 'ELC-0900',
    type: 'manual_out',
    quantity: -5,
    referenceType: null,
    referenceKey: null,
    reason: 'cleared legacy stock prior to archiving',
    actorKey: 'manager',
    daysAgo: 9,
  },
  {
    sku: 'PKG-3002',
    type: 'manual_out',
    quantity: -2,
    referenceType: null,
    referenceKey: null,
    reason: 'damaged rolls discarded',
    actorKey: 'staff',
    daysAgo: 4,
  },
  {
    sku: 'PKG-3002',
    type: 'adjustment',
    quantity: -1,
    referenceType: null,
    referenceKey: null,
    reason: 'monthly cycle count reconciliation',
    actorKey: 'manager',
    daysAgo: 2,
  },
];

export function formatDemoInvoiceNumber(year: number, sequence: number): string {
  return `INV-${year}-${String(sequence).padStart(6, '0')}`;
}

export function buildDemoUsers(env: Record<string, string | undefined>): DemoUserSpec[] {
  const adminName = env.SEED_ADMIN_NAME ?? 'System Admin';
  const adminEmail = (env.SEED_ADMIN_EMAIL ?? 'admin@inventory.local')
    .trim()
    .toLowerCase();
  const adminPassword = env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';

  return [
    {
      key: 'admin',
      name: adminName,
      email: adminEmail,
      password: adminPassword,
      role: 'admin',
    },
    {
      key: 'manager',
      name: 'Nadia Rahman',
      email: (env.DEMO_MANAGER_EMAIL ?? 'manager@inventory.local')
        .trim()
        .toLowerCase(),
      password: env.DEMO_MANAGER_PASSWORD ?? 'Manager1234!',
      role: 'manager',
    },
    {
      key: 'staff',
      name: 'Tariq Hasan',
      email: (env.DEMO_STAFF_EMAIL ?? 'staff@inventory.local')
        .trim()
        .toLowerCase(),
      password: env.DEMO_STAFF_PASSWORD ?? 'Staff1234!',
      role: 'staff',
    },
  ];
}

/**
 * Simulates the full chronological stock ledger for demo data so every product's
 * quantity_on_hand, weighted average_cost, and sales order unit_cost snapshots
 * are 100% reconciled with stock_movements.
 */
export function simulateDemoLedger(): {
  productStates: Map<string, SimulatedProductState>;
  movements: SimulatedMovement[];
  salesItemCostSnapshots: Map<string, string>;
} {
  const productStates = new Map<string, SimulatedProductState>();
  for (const product of DEMO_PRODUCTS) {
    productStates.set(product.sku, {
      sku: product.sku,
      quantityOnHand: 0,
      averageCost: '0.0000',
    });
  }

  type TimelineEvent = {
    daysAgo: number;
    order: number;
    run: () => void;
  };

  const movements: SimulatedMovement[] = [];
  const salesItemCostSnapshots = new Map<string, string>();
  const events: TimelineEvent[] = [];

  const applyMovement = (
    sku: string,
    type: StockMovementType,
    quantity: number,
    actorKey: 'admin' | 'manager' | 'staff',
    daysAgo: number,
    reason: string,
    referenceType: string | null,
    referenceKey: string | null,
    unitCost?: number,
  ): string => {
    const state = productStates.get(sku);
    if (!state) {
      throw new Error(`Unknown demo SKU: ${sku}`);
    }
    if (quantity === 0) {
      throw new Error(`Movement quantity cannot be zero for ${sku}`);
    }

    let nextAverageCost = state.averageCost;
    if (quantity > 0 && unitCost !== undefined) {
      nextAverageCost = calculateWeightedAverageCost(
        state.quantityOnHand,
        state.averageCost,
        quantity,
        unitCost,
      );
    }

    const nextQty = state.quantityOnHand + quantity;
    if (nextQty < 0) {
      throw new Error(
        `Demo ledger went negative for ${sku}: ${state.quantityOnHand} + ${quantity}`,
      );
    }

    const snapshotCost = state.averageCost;
    state.quantityOnHand = nextQty;
    state.averageCost = nextAverageCost;

    movements.push({
      sku,
      type,
      quantity,
      quantityAfter: nextQty,
      unitCostSnapshot: snapshotCost,
      referenceType,
      referenceKey,
      reason,
      actorKey,
      daysAgo,
    });

    return snapshotCost;
  };

  // 1. Manual movements (opening balances, write-offs, adjustments)
  DEMO_MANUAL_MOVEMENTS.forEach((entry, idx) => {
    events.push({
      daysAgo: entry.daysAgo,
      order: 10 + idx,
      run: () => {
        applyMovement(
          entry.sku,
          entry.type,
          entry.quantity,
          entry.actorKey,
          entry.daysAgo,
          entry.reason,
          entry.referenceType,
          entry.referenceKey,
          entry.unitCost,
        );
      },
    });
  });

  // 2. Purchase order receipts
  DEMO_PURCHASE_ORDERS.forEach((po, poIdx) => {
    po.receipts.forEach((receipt, rIdx) => {
      events.push({
        daysAgo: receipt.daysAgo,
        order: 100 + poIdx * 10 + rIdx,
        run: () => {
          for (const line of receipt.lines) {
            applyMovement(
              line.sku,
              'purchase_receipt',
              line.quantity,
              receipt.receivedByKey,
              receipt.daysAgo,
              `Purchase order ${po.number} receipt`,
              'purchase_order',
              po.key,
              line.unitCost,
            );
          }
        },
      });
    });
  });

  // 3. Sales order confirmations and reversals
  DEMO_SALES_ORDERS.forEach((so, soIdx) => {
    if (so.confirmedDaysAgo !== null) {
      const confirmedDaysAgo = so.confirmedDaysAgo;
      events.push({
        daysAgo: confirmedDaysAgo,
        order: 200 + soIdx * 10,
        run: () => {
          for (const item of so.items) {
            const costSnapshot = applyMovement(
              item.sku,
              'sale',
              -item.quantity,
              so.createdByKey,
              confirmedDaysAgo,
              `Sales order ${so.key} confirmed`,
              'sales_order',
              so.key,
            );
            salesItemCostSnapshots.set(`${so.key}:${item.sku}`, costSnapshot);
          }
        },
      });
    }

    if (so.status === 'cancelled' && so.cancelledDaysAgo !== null && so.confirmedDaysAgo !== null) {
      const cancelledDaysAgo = so.cancelledDaysAgo;
      events.push({
        daysAgo: cancelledDaysAgo,
        order: 200 + soIdx * 10 + 5,
        run: () => {
          for (const item of so.items) {
            const lineCost = Number.parseFloat(
              salesItemCostSnapshots.get(`${so.key}:${item.sku}`) ?? '0',
            );
            applyMovement(
              item.sku,
              'sale_reversal',
              item.quantity,
              'manager',
              cancelledDaysAgo,
              `Sales order ${so.key} cancelled`,
              'sales_order',
              so.key,
              lineCost,
            );
          }
        },
      });
    }
  });

  // Chronological order: older (higher daysAgo) first, then stable order
  events.sort((a, b) => b.daysAgo - a.daysAgo || a.order - b.order);
  for (const event of events) {
    event.run();
  }

  return { productStates, movements, salesItemCostSnapshots };
}
