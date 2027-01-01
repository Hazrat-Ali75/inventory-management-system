import type { Database } from '../db/client';
import type { StockMovementType } from '../db/schema';

export type StockTransactionExecutor = Parameters<
  Parameters<Database['transaction']>[0]
>[0];

export interface ApplyStockMovementInput {
  productId: string;
  type: StockMovementType;
  /** Signed non-zero integer: positive adds stock, negative removes stock. */
  delta: number;
  /** Optional unit cost for incoming stock; recalculates weighted average cost when delta > 0. */
  unitCost?: number | null;
  reason: string;
  userId: string;
  ip?: string | null;
  referenceType?: string | null;
  referenceId?: string | null;
  /** Allow returning stock to an archived product (e.g. sale reversal). Defaults to false. */
  allowArchived?: boolean;
}

export interface StockMovementListItem {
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
  createdAt: Date;
}

export interface AppliedStockMovementResult {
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
    createdAt: Date;
  };
  product: {
    id: string;
    sku: string;
    name: string;
    quantityOnHand: number;
    averageCost?: string;
  };
}
