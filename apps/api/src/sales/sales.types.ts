import type { SalesOrderStatus } from '../db/schema';

export interface SalesOrderListItem {
  id: string;
  invoiceNumber: string | null;
  customerName: string;
  customerPhone: string | null;
  status: SalesOrderStatus;
  total: string;
  createdBy: string;
  createdByName: string | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  itemCount: number;
  totalQuantity: number;
}

export interface SalesOrderItemBase {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  productArchivedAt: Date | null;
  quantity: number;
  unitPrice: string;
  lineTotal: string;
}

export interface SalesOrderItemWithCost extends SalesOrderItemBase {
  unitCost: string;
}

export type SalesOrderItemResponse =
  | SalesOrderItemBase
  | SalesOrderItemWithCost;

export interface SalesOrderDetailBase {
  id: string;
  invoiceNumber: string | null;
  customerName: string;
  customerPhone: string | null;
  status: SalesOrderStatus;
  total: string;
  createdBy: string;
  createdByName: string | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: SalesOrderItemBase[];
}

export interface SalesOrderDetailWithCost
  extends Omit<SalesOrderDetailBase, 'items'> {
  items: SalesOrderItemWithCost[];
}

export type SalesOrderDetailResponse =
  | SalesOrderDetailBase
  | SalesOrderDetailWithCost;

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

export interface SalesInvoiceResponse {
  salesOrderId: string;
  invoiceNumber: string;
  status: 'confirmed' | 'cancelled';
  isVoid: boolean;
  customerName: string;
  customerPhone: string | null;
  createdByName: string | null;
  confirmedAt: Date | null;
  cancelledAt: Date | null;
  currency: 'BDT';
  total: string;
  items: SalesInvoiceItem[];
}
