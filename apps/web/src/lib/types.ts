export type UserRole = 'admin' | 'manager' | 'staff';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
}

export interface PaginatedResponse<T> {
  data: T[];
  meta: PaginationMeta;
}

export interface Category {
  id: string;
  name: string;
  productCount?: number;
  createdAt: string;
  updatedAt: string;
}

export type ProductStockStatus = 'in' | 'low' | 'out';

export type ProductSortOption =
  | 'name'
  | '-name'
  | 'sku'
  | '-sku'
  | 'price'
  | '-price'
  | 'quantity'
  | '-quantity'
  | 'createdAt'
  | '-createdAt';

export interface Product {
  id: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  averageCost?: string;
  sellingPrice: string;
  quantityOnHand: number;
  minStockLevel: number;
  imageUrl: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProductSupplierLink {
  supplierId: string;
  supplierName: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  lastUnitCost?: string | null;
}

export interface ProductMovement {
  id: string;
  type: string;
  quantity: number;
  quantityAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string;
  userId: string;
  userName: string | null;
  createdAt: string;
}

export interface ProductDetail extends Product {
  suppliers: ProductSupplierLink[];
  recentMovements: ProductMovement[];
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SuppliedProduct {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantityOnHand: number;
  sellingPrice: string;
  lastUnitCost: string | null;
  archivedAt: string | null;
}

export interface SupplierPurchaseOrder {
  id: string;
  number: string;
  status: string;
  orderedAt: string | null;
  createdAt: string;
}

export interface SupplierDetail extends Supplier {
  products: SuppliedProduct[];
  purchaseOrders: SupplierPurchaseOrder[];
}

export type StockMovementType =
  | 'purchase_receipt'
  | 'sale'
  | 'sale_reversal'
  | 'manual_in'
  | 'manual_out'
  | 'adjustment';

export type ManualStockMovementType =
  | 'manual_in'
  | 'manual_out'
  | 'adjustment';

export interface StockMovementRecord {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  type: StockMovementType;
  quantity: number;
  quantityAfter: number;
  referenceType: string | null;
  referenceId: string | null;
  reason: string;
  userId: string;
  userName: string | null;
  userEmail: string | null;
  createdAt: string;
}

export interface CreateStockMovementResponse {
  movement: {
    id: string;
    productId: string;
    type: StockMovementType;
    quantity: number;
    quantityAfter: number;
    referenceType: string | null;
    referenceId: string | null;
    reason: string;
    userId: string;
    createdAt: string;
  };
  product: {
    id: string;
    sku: string;
    name: string;
    quantityOnHand: number;
    averageCost?: string;
  };
}

export type PurchaseOrderStatus =
  | 'draft'
  | 'ordered'
  | 'partly_received'
  | 'received'
  | 'cancelled'
  | 'closed';

export interface PurchaseOrderListItem {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  createdBy: string;
  createdByName: string | null;
  orderedAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  totalQuantity: number;
  receivedQuantity: number;
  totalCost?: string;
}

export interface PurchaseOrderLineItem {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  productArchivedAt: string | null;
  quantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
  unitCost?: string;
  lineTotal?: string;
}

export interface GoodsReceiptSummary {
  id: string;
  purchaseOrderId: string;
  idempotencyKey: string;
  receivedBy: string;
  receivedByName: string | null;
  createdAt: string;
}

export interface PurchaseOrderDetail {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  supplierContactPerson: string | null;
  supplierPhone: string | null;
  supplierEmail: string | null;
  status: PurchaseOrderStatus;
  createdBy: string;
  createdByName: string | null;
  orderedAt: string | null;
  createdAt: string;
  updatedAt: string;
  totalCost?: string;
  items: PurchaseOrderLineItem[];
  receipts: GoodsReceiptSummary[];
}

export interface ReceivePurchaseOrderResponse {
  order: PurchaseOrderDetail;
  receipt: GoodsReceiptSummary;
  idempotentReplay: boolean;
}

export type SalesOrderStatus = 'draft' | 'confirmed' | 'cancelled';

export interface SalesOrderListItem {
  id: string;
  invoiceNumber: string | null;
  customerName: string;
  customerPhone: string | null;
  status: SalesOrderStatus;
  total: string;
  createdBy: string;
  createdByName: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount: number;
  totalQuantity: number;
}

export interface SalesOrderLineItem {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  productArchivedAt: string | null;
  quantity: number;
  unitPrice: string;
  unitCost?: string;
  lineTotal: string;
}

export interface SalesOrderDetail {
  id: string;
  invoiceNumber: string | null;
  customerName: string;
  customerPhone: string | null;
  status: SalesOrderStatus;
  total: string;
  createdBy: string;
  createdByName: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  items: SalesOrderLineItem[];
}

export interface SalesInvoiceItem {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface SalesInvoice {
  salesOrderId: string;
  invoiceNumber: string;
  status: 'confirmed' | 'cancelled';
  isVoid: boolean;
  customerName: string;
  customerPhone: string | null;
  createdByName: string | null;
  confirmedAt: string | null;
  cancelledAt: string | null;
  currency: 'BDT';
  total: string;
  items: SalesInvoiceItem[];
}

export interface LowStockItem {
  productId: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  quantityOnHand: number;
  minStockLevel: number;
  deficit: number;
  status: 'out' | 'low';
  averageCost?: string;
}

export interface LowStockReport {
  data: LowStockItem[];
  meta: {
    total: number;
    outOfStockCount: number;
    lowStockCount: number;
  };
}

export interface StockValuationItem {
  productId: string;
  sku: string;
  name: string;
  categoryId: string;
  categoryName: string;
  unit: string;
  quantityOnHand: number;
  minStockLevel: number;
  averageCost: string;
  sellingPrice: string;
  stockValue: string;
  potentialRevenue: string;
}

export interface StockValuationReport {
  data: StockValuationItem[];
  summary: {
    productCount: number;
    totalUnits: number;
    totalStockValue: string;
    totalPotentialRevenue: string;
  };
}

export interface SalesReportRow {
  salesOrderId: string;
  invoiceNumber: string | null;
  customerName: string;
  customerPhone: string | null;
  status: SalesOrderStatus;
  confirmedAt: string | null;
  createdByName: string | null;
  itemCount: number;
  totalUnits: number;
  totalRevenue: string;
  totalCost: string;
  grossProfit: string;
}

export interface SalesReport {
  data: SalesReportRow[];
  summary: {
    orderCount: number;
    totalUnits: number;
    totalRevenue: string;
    totalCost: string;
    grossProfit: string;
  };
}

export interface PurchasesReportRow {
  purchaseOrderId: string;
  number: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  orderedAt: string | null;
  createdAt: string;
  createdByName: string | null;
  itemCount: number;
  totalOrderedUnits: number;
  totalReceivedUnits: number;
  orderedCost: string;
  receivedCost: string;
}

export interface PurchasesReport {
  data: PurchasesReportRow[];
  summary: {
    orderCount: number;
    totalOrderedUnits: number;
    totalReceivedUnits: number;
    totalOrderedCost: string;
    totalReceivedCost: string;
  };
}

export interface DashboardRecentMovement {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  type: StockMovementType;
  quantity: number;
  quantityAfter: number;
  reason: string;
  userName: string | null;
  createdAt: string;
}

export interface DashboardDailyActivityPoint {
  date: string;
  salesRevenue: number;
  grossProfit: number;
  purchasesCost: number;
}

export interface DashboardTopSellingProductPoint {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  unitsSold: number;
  orderCount: number;
  revenue: number;
  grossProfit: number;
}

export interface DashboardTopProductPoint {
  productId: string;
  sku: string;
  name: string;
  unit: string;
  quantityOnHand: number;
  stockValue: number;
  potentialRevenue: number;
}

export interface DashboardChartsData {
  dailyActivity: DashboardDailyActivityPoint[];
  topSellingProducts: DashboardTopSellingProductPoint[];
  stockHealth: {
    healthy: number;
    low: number;
    out: number;
  };
  topProductsByValue: DashboardTopProductPoint[];
}

export interface DashboardReport {
  kpis: {
    totalProducts: number;
    totalUnitsOnHand: number;
    totalStockValue: string;
    lowStockCount: number;
    outOfStockCount: number;
    openPurchaseOrdersCount: number;
    salesLast30Days: {
      orderCount: number;
      totalRevenue: string;
      totalCost: string;
      grossProfit: string;
    };
    purchasesLast30Days: {
      orderCount: number;
      totalOrderedCost: string;
      totalReceivedCost: string;
    };
  };
  lowStockItems: LowStockItem[];
  recentMovements: DashboardRecentMovement[];
  charts?: DashboardChartsData;
}

export interface AuditLogRecord {
  id: string;
  userId: string | null;
  userName: string | null;
  userEmail: string | null;
  action: string;
  entityType: string;
  entityId: string | null;
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  ip: string | null;
  createdAt: string;
}
