import type { PurchaseOrderStatus, UserRole } from '../db/schema';
import { canViewCost } from '../products/products.service';
import type {
  PurchaseOrderDetailResponse,
  PurchaseOrderDetailWithCost,
  PurchaseOrderListItem,
  PurchaseOrderListItemWithCost,
} from './purchases.types';

const SCALE = 10_000n;

function toScaledBigInt(value: string | number): bigint {
  const str = typeof value === 'number' ? value.toFixed(4) : value.trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = BigInt(intPartRaw || '0');
  const fracPart = BigInt(fracPartRaw.padEnd(4, '0').slice(0, 4));
  const scaled = intPart * SCALE + fracPart;
  return negative ? -scaled : scaled;
}

function formatScaledToTwoDecimals(scaledTotal: bigint): string {
  // scaledTotal is in 1e-4 units; round half-up to 1e-2 units (divide by 100)
  const negative = scaledTotal < 0n;
  const abs = negative ? -scaledTotal : scaledTotal;
  const cents = (abs + 50n) / 100n;
  const whole = cents / 100n;
  const frac = (cents % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

export function formatPurchaseOrderNumber(
  year: number,
  sequence: number,
): string {
  return `PO-${year}-${String(sequence).padStart(6, '0')}`;
}

export function parsePurchaseOrderSequence(
  poNumber: string,
  year: number,
): number {
  const prefix = `PO-${year}-`;
  if (!poNumber.startsWith(prefix)) {
    return 0;
  }
  const suffix = poNumber.slice(prefix.length);
  if (!/^\d+$/.test(suffix)) {
    return 0;
  }
  const parsed = Number.parseInt(suffix, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function calculateLineTotal(
  quantity: number,
  unitCost: string | number,
): string {
  const scaled = BigInt(quantity) * toScaledBigInt(unitCost);
  return formatScaledToTwoDecimals(scaled);
}

export function calculateOrderTotal(
  items: ReadonlyArray<{ quantity: number; unitCost: string | number }>,
): string {
  let sum = 0n;
  for (const item of items) {
    sum += BigInt(item.quantity) * toScaledBigInt(item.unitCost);
  }
  return formatScaledToTwoDecimals(sum);
}

export function determinePostReceiptStatus(
  items: ReadonlyArray<{ quantity: number; receivedQuantity: number }>,
): 'partly_received' | 'received' {
  const allReceived =
    items.length > 0 &&
    items.every((item) => item.receivedQuantity >= item.quantity);
  return allReceived ? 'received' : 'partly_received';
}

export function canTransitionPurchaseOrderStatus(
  current: PurchaseOrderStatus,
  target: 'ordered' | 'cancelled' | 'closed',
): boolean {
  if (target === 'ordered') {
    return current === 'draft';
  }
  if (target === 'cancelled') {
    return current === 'draft' || current === 'ordered';
  }
  if (target === 'closed') {
    return current === 'partly_received';
  }
  return false;
}

export function serializePurchaseOrderListItemForRole(
  item: PurchaseOrderListItemWithCost,
  role: UserRole,
): PurchaseOrderListItem {
  if (canViewCost(role)) {
    return item;
  }
  const { totalCost: _hidden, ...withoutCost } = item;
  return withoutCost;
}

export function serializePurchaseOrderDetailForRole(
  detail: PurchaseOrderDetailWithCost,
  role: UserRole,
): PurchaseOrderDetailResponse {
  if (canViewCost(role)) {
    return detail;
  }

  const { totalCost: _hiddenTotal, items, ...headerWithoutCost } = detail;
  return {
    ...headerWithoutCost,
    items: items.map(
      ({ unitCost: _hiddenUnitCost, lineTotal: _hiddenLineTotal, ...item }) =>
        item,
    ),
  };
}
