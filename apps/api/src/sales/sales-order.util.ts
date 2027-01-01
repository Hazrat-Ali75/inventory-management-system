import type { SalesOrderStatus, UserRole } from '../db/schema';
import { canViewCost } from '../products/products.service';
import type {
  SalesOrderDetailResponse,
  SalesOrderDetailWithCost,
} from './sales.types';

function toCentsBigInt(value: string | number): bigint {
  const str = typeof value === 'number' ? value.toFixed(2) : value.trim();
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPartRaw, fracPartRaw = ''] = unsigned.split('.');
  const intPart = BigInt(intPartRaw || '0');
  const fracPart = BigInt(fracPartRaw.padEnd(2, '0').slice(0, 2));
  const cents = intPart * 100n + fracPart;
  return negative ? -cents : cents;
}

function formatCents(cents: bigint): string {
  const negative = cents < 0n;
  const abs = negative ? -cents : cents;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${negative ? '-' : ''}${whole.toString()}.${frac}`;
}

export function formatInvoiceNumber(year: number, sequence: number): string {
  return `INV-${year}-${String(sequence).padStart(6, '0')}`;
}

export function calculateSalesLineTotal(
  quantity: number,
  unitPrice: string | number,
): string {
  return formatCents(BigInt(quantity) * toCentsBigInt(unitPrice));
}

export function calculateSalesOrderTotal(
  items: ReadonlyArray<{ quantity: number; unitPrice: string | number }>,
): string {
  let sum = 0n;
  for (const item of items) {
    sum += BigInt(item.quantity) * toCentsBigInt(item.unitPrice);
  }
  return formatCents(sum);
}

export function canTransitionSalesOrderStatus(
  current: SalesOrderStatus,
  target: 'confirmed' | 'cancelled',
): boolean {
  if (target === 'confirmed') {
    return current === 'draft';
  }
  if (target === 'cancelled') {
    return current === 'draft' || current === 'confirmed';
  }
  return false;
}

export function serializeSalesOrderDetailForRole(
  detail: SalesOrderDetailWithCost,
  role: UserRole,
): SalesOrderDetailResponse {
  if (canViewCost(role)) {
    return detail;
  }

  return {
    ...detail,
    items: detail.items.map(({ unitCost: _hidden, ...item }) => item),
  };
}
