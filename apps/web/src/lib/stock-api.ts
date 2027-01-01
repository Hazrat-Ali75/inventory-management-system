import { apiFetch } from './api-client';
import type {
  CreateStockMovementResponse,
  ManualStockMovementType,
  PaginatedResponse,
  StockMovementRecord,
  StockMovementType,
} from './types';

export interface ListStockMovementsParams {
  page?: number;
  limit?: number;
  productId?: string;
  type?: StockMovementType | '';
  userId?: string;
  q?: string;
  from?: string;
  to?: string;
}

export interface CreateStockMovementPayload {
  productId: string;
  type: ManualStockMovementType;
  quantity: number;
  unitCost?: number;
  reason: string;
}

export const stockApi = {
  list(
    params: ListStockMovementsParams = {},
  ): Promise<PaginatedResponse<StockMovementRecord>> {
    const search = new URLSearchParams();
    if (params.page) search.set('page', String(params.page));
    if (params.limit) search.set('limit', String(params.limit));
    if (params.productId) search.set('productId', params.productId);
    if (params.type) search.set('type', params.type);
    if (params.userId) search.set('userId', params.userId);
    if (params.q?.trim()) search.set('q', params.q.trim());
    if (params.from) search.set('from', params.from);
    if (params.to) search.set('to', params.to);

    const qs = search.toString();
    return apiFetch<PaginatedResponse<StockMovementRecord>>(
      qs ? `/stock-movements?${qs}` : '/stock-movements',
      { method: 'GET' },
    );
  },

  create(
    payload: CreateStockMovementPayload,
  ): Promise<CreateStockMovementResponse> {
    return apiFetch<CreateStockMovementResponse>('/stock-movements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
