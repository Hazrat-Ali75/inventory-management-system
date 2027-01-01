import { apiFetch } from './api-client';
import type {
  PaginatedResponse,
  SalesInvoice,
  SalesOrderDetail,
  SalesOrderListItem,
  SalesOrderStatus,
} from './types';

export interface ListSalesOrdersParams {
  page?: number;
  limit?: number;
  q?: string;
  status?: SalesOrderStatus | '';
}

export interface SalesOrderItemPayload {
  productId: string;
  quantity: number;
  unitPrice?: number;
}

export interface CreateSalesOrderPayload {
  customerName: string;
  customerPhone?: string;
  items: SalesOrderItemPayload[];
}

export interface UpdateSalesOrderPayload {
  customerName?: string;
  customerPhone?: string | null;
  items?: SalesOrderItemPayload[];
}

export const SALES_ORDER_STATUS_META: Record<
  SalesOrderStatus,
  { label: string; className: string }
> = {
  draft: {
    label: 'Draft',
    className: 'bg-slate-100 text-slate-700 ring-1 ring-slate-300/70',
  },
  confirmed: {
    label: 'Confirmed',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
  },
  cancelled: {
    label: 'Cancelled',
    className: 'bg-red-50 text-red-700 ring-1 ring-red-600/20',
  },
};

export const salesApi = {
  list(
    params: ListSalesOrdersParams = {},
  ): Promise<PaginatedResponse<SalesOrderListItem>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.status) search.set('status', params.status);

    const qs = search.toString();
    return apiFetch<PaginatedResponse<SalesOrderListItem>>(
      qs ? `/sales-orders?${qs}` : '/sales-orders',
      { method: 'GET' },
    );
  },

  get(id: string): Promise<SalesOrderDetail> {
    return apiFetch<SalesOrderDetail>(`/sales-orders/${id}`, {
      method: 'GET',
    });
  },

  create(payload: CreateSalesOrderPayload): Promise<SalesOrderDetail> {
    return apiFetch<SalesOrderDetail>('/sales-orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  update(
    id: string,
    payload: UpdateSalesOrderPayload,
  ): Promise<SalesOrderDetail> {
    return apiFetch<SalesOrderDetail>(`/sales-orders/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  confirm(id: string): Promise<SalesOrderDetail> {
    return apiFetch<SalesOrderDetail>(`/sales-orders/${id}/confirm`, {
      method: 'POST',
    });
  },

  cancel(id: string): Promise<SalesOrderDetail> {
    return apiFetch<SalesOrderDetail>(`/sales-orders/${id}/cancel`, {
      method: 'POST',
    });
  },

  getInvoice(id: string): Promise<SalesInvoice> {
    return apiFetch<SalesInvoice>(`/sales-orders/${id}/invoice`, {
      method: 'GET',
    });
  },
};
