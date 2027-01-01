import type {
  PurchaseOrderStatus,
  SalesOrderStatus,
  StockMovementType,
} from '../db/schema';

export interface LowStockItemBase {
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
}

export interface LowStockItemWithCost extends LowStockItemBase {
  averageCost: string;
}

export type LowStockItemResponse = LowStockItemBase | LowStockItemWithCost;

export interface LowStockReportResponse {
  data: LowStockItemResponse[];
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

export interface StockValuationReportResponse {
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
  confirmedAt: Date | null;
  createdByName: string | null;
  itemCount: number;
  totalUnits: number;
  totalRevenue: string;
  totalCost: string;
  grossProfit: string;
}

export interface SalesReportResponse {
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
  orderedAt: Date | null;
  createdAt: Date;
  createdByName: string | null;
  itemCount: number;
  totalOrderedUnits: number;
  totalReceivedUnits: number;
  orderedCost: string;
  receivedCost: string;
}

export interface PurchasesReportResponse {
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
  createdAt: Date;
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

export interface DashboardReportResponse {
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
  lowStockItems: LowStockItemWithCost[];
  recentMovements: DashboardRecentMovement[];
  charts: DashboardChartsData;
}
