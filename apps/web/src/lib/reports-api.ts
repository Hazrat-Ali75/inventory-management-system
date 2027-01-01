import { ApiError, apiFetch, getApiBaseUrl } from './api-client';
import type {
  AuditLogRecord,
  DashboardReport,
  LowStockReport,
  PaginatedResponse,
  PurchaseOrderStatus,
  PurchasesReport,
  SalesOrderStatus,
  SalesReport,
  StockValuationReport,
} from './types';

export interface StockValueReportParams {
  q?: string;
  categoryId?: string;
}

export interface SalesReportParams {
  from?: string;
  to?: string;
  status?: SalesOrderStatus | '';
}

export interface PurchasesReportParams {
  from?: string;
  to?: string;
  status?: PurchaseOrderStatus | '';
  supplierId?: string;
}

export interface AuditLogsParams {
  page?: number;
  limit?: number;
  userId?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  from?: string;
  to?: string;
}

export function buildReportQueryString(
  params: Record<string, string | number | undefined | null>,
): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && String(value).trim() !== '') {
      search.set(key, String(value).trim());
    }
  }
  return search.toString();
}

export const reportsApi = {
  getLowStock(): Promise<LowStockReport> {
    return apiFetch<LowStockReport>('/reports/low-stock', { method: 'GET' });
  },

  getDashboard(): Promise<DashboardReport> {
    return apiFetch<DashboardReport>('/reports/dashboard', { method: 'GET' });
  },

  getStockValue(
    params: StockValueReportParams = {},
  ): Promise<StockValuationReport> {
    const qs = buildReportQueryString({
      q: params.q,
      categoryId: params.categoryId,
    });
    return apiFetch<StockValuationReport>(
      qs ? `/reports/stock-value?${qs}` : '/reports/stock-value',
      { method: 'GET' },
    );
  },

  getSales(params: SalesReportParams = {}): Promise<SalesReport> {
    const qs = buildReportQueryString({
      from: params.from,
      to: params.to,
      status: params.status || undefined,
    });
    return apiFetch<SalesReport>(
      qs ? `/reports/sales?${qs}` : '/reports/sales',
      { method: 'GET' },
    );
  },

  getPurchases(params: PurchasesReportParams = {}): Promise<PurchasesReport> {
    const qs = buildReportQueryString({
      from: params.from,
      to: params.to,
      status: params.status || undefined,
      supplierId: params.supplierId,
    });
    return apiFetch<PurchasesReport>(
      qs ? `/reports/purchases?${qs}` : '/reports/purchases',
      { method: 'GET' },
    );
  },

  async downloadCsv(
    endpoint:
      | '/reports/stock-value'
      | '/reports/sales'
      | '/reports/purchases'
      | '/reports/low-stock',
    params: Record<string, string | number | undefined | null>,
    fallbackFilename: string,
  ): Promise<void> {
    const qs = buildReportQueryString({ ...params, format: 'csv' });
    const url = `${getApiBaseUrl()}${endpoint}?${qs}`;

    let response = await fetch(url, {
      method: 'GET',
      credentials: 'include',
    });

    if (response.status === 401) {
      const refreshed = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
      })
        .then((r) => r.ok)
        .catch(() => false);
      if (refreshed) {
        response = await fetch(url, {
          method: 'GET',
          credentials: 'include',
        });
      }
    }

    if (!response.ok) {
      throw new ApiError({
        statusCode: response.status,
        code: 'CSV_EXPORT_FAILED',
        message: 'Failed to export CSV report.',
        details: null,
      });
    }

    const disposition = response.headers.get('content-disposition') ?? '';
    const match = disposition.match(/filename="([^"]+)"/i);
    const filename = match?.[1] ?? fallbackFilename;

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    try {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  },
};

export const auditApi = {
  list(params: AuditLogsParams = {}): Promise<PaginatedResponse<AuditLogRecord>> {
    const qs = buildReportQueryString({
      page: params.page,
      limit: params.limit,
      userId: params.userId,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      from: params.from,
      to: params.to,
    });
    return apiFetch<PaginatedResponse<AuditLogRecord>>(
      qs ? `/audit-logs?${qs}` : '/audit-logs',
      { method: 'GET' },
    );
  },
};
