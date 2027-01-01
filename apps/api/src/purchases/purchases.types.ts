import type { PurchaseOrderStatus } from '../db/schema';

export interface PurchaseOrderListItemBase {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  status: PurchaseOrderStatus;
  createdBy: string;
  createdByName: string | null;
  orderedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  itemCount: number;
  totalQuantity: number;
  receivedQuantity: number;
}

export interface PurchaseOrderListItemWithCost
  extends PurchaseOrderListItemBase {
  totalCost: string;
}

export type PurchaseOrderListItem =
  | PurchaseOrderListItemBase
  | PurchaseOrderListItemWithCost;

export interface PurchaseOrderItemBase {
  id: string;
  productId: string;
  productSku: string;
  productName: string;
  productUnit: string;
  productArchivedAt: Date | null;
  quantity: number;
  receivedQuantity: number;
  remainingQuantity: number;
}

export interface PurchaseOrderItemWithCost extends PurchaseOrderItemBase {
  unitCost: string;
  lineTotal: string;
}

export type PurchaseOrderItemResponse =
  | PurchaseOrderItemBase
  | PurchaseOrderItemWithCost;

export interface GoodsReceiptSummary {
  id: string;
  purchaseOrderId: string;
  idempotencyKey: string;
  receivedBy: string;
  receivedByName: string | null;
  createdAt: Date;
}

export interface PurchaseOrderDetailBase {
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
  orderedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  items: PurchaseOrderItemBase[];
  receipts: GoodsReceiptSummary[];
}

export interface PurchaseOrderDetailWithCost
  extends Omit<PurchaseOrderDetailBase, 'items'> {
  totalCost: string;
  items: PurchaseOrderItemWithCost[];
}

export type PurchaseOrderDetailResponse =
  | PurchaseOrderDetailBase
  | PurchaseOrderDetailWithCost;

export interface ReceivePurchaseOrderResponse {
  order: PurchaseOrderDetailResponse;
  receipt: GoodsReceiptSummary;
  idempotentReplay: boolean;
}
