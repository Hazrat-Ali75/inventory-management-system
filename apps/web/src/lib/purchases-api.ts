import { apiFetch } from './api-client';
import type {
  PaginatedResponse,
  PurchaseOrderDetail,
  PurchaseOrderListItem,
  PurchaseOrderStatus,
  ReceivePurchaseOrderResponse,
} from './types';

export interface ListPurchaseOrdersParams {
  page?: number;
  limit?: number;
  q?: string;
  status?: PurchaseOrderStatus | '';
  supplierId?: string;
}

export interface PurchaseOrderItemPayload {
  productId: string;
  quantity: number;
  unitCost: number;
}

export interface CreatePurchaseOrderPayload {
  supplierId: string;
  items: PurchaseOrderItemPayload[];
}

export interface UpdatePurchaseOrderPayload {
  supplierId?: string;
  items?: PurchaseOrderItemPayload[];
}

export interface ReceivePurchaseOrderPayload {
  idempotencyKey: string;
  items: Array<{
    productId: string;
    quantity: number;
  }>;
}

export const PURCHASE_ORDER_STATUS_META: Record<
  PurchaseOrderStatus,
  { label: string; className: string }
> = {
  draft: {
    label: 'Draft',
    className: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300/70',
  },
  ordered: {
    label: 'Ordered',
    className: 'bg-sky-50 text-sky-700 ring-1 ring-sky-600/20',
  },
  partly_received: {
    label: 'Partly Received',
    className: 'bg-amber-50 text-amber-800 ring-1 ring-amber-600/20',
  },
  received: {
    label: 'Received',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  },
  closed: {
    label: 'Closed',
    className: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-600/20',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-red-50 text-red-700 ring-1 ring-red-600/20',
  },
};

export function createReceiptIdempotencyKey(): string {
  if (
    typeof crypto !== 'undefined' &&
    typeof crypto.randomUUID === 'function'
  ) {
    return `rcpt-${crypto.randomUUID()}`;
  }
  return `rcpt-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export const purchasesApi = {
  list(
    params: ListPurchaseOrdersParams = {},
  ): Promise<PaginatedResponse<PurchaseOrderListItem>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.status) search.set('status', params.status);
    if (params.supplierId) search.set('supplierId', params.supplierId);

    const qs = search.toString();
    return apiFetch<PaginatedResponse<PurchaseOrderListItem>>(
      qs ? `/purchase-orders?${qs}` : '/purchase-orders',
      { method: 'GET' },
    );
  },

  get(id: string): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>(`/purchase-orders/${id}`, {
      method: 'GET',
    });
  },

  create(payload: CreatePurchaseOrderPayload): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>('/purchase-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: UpdatePurchaseOrderPayload,
  ): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>(`/purchase-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  order(id: string): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>(`/purchase-orders/${id}/order`, {
      method: 'POST',
    });
  },

  cancel(id: string): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>(`/purchase-orders/${id}/cancel`, {
      method: 'POST',
    });
  },

  close(id: string): Promise<PurchaseOrderDetail> {
    return apiFetch<PurchaseOrderDetail>(`/purchase-orders/${id}/close`, {
      method: 'POST',
    });
  },

  receive(
    id: string,
    payload: ReceivePurchaseOrderPayload,
  ): Promise<ReceivePurchaseOrderResponse> {
    return apiFetch<ReceivePurchaseOrderResponse>(
      `/purchase-orders/${id}/receive`,
      {
        method: 'POST',
        headers: {
          'Idempotency-Key': payload.idempotencyKey,
        },
        body: JSON.stringify(payload),
      },
    );
  },
};
