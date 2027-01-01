import { auditApi, buildReportQueryString, reportsApi } from './reports-api';

describe('reports-api helpers', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('builds clean query strings omitting empty/null values', () => {
    expect(
      buildReportQueryString({
        from: '2026-01-01',
        to: '',
        status: 'confirmed',
        supplierId: undefined,
      }),
    ).toBe('from=2026-01-01&status=confirmed');
  });

  it('calls low-stock and audit-logs endpoints cleanly', async () => {
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: [],
          meta: { total: 0, outOfStockCount: 0, lowStockCount: 0 },
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          data: [],
          meta: { page: 1, limit: 25, total: 0 },
        }),
      });
    global.fetch = mockFetch as unknown as typeof fetch;

    await reportsApi.getLowStock();
    await auditApi.list({ entityType: 'product', page: 1, limit: 25 });

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][0]).toContain('/reports/low-stock');
    expect(mockFetch.mock.calls[1][0]).toContain(
      '/audit-logs?page=1&limit=25&entityType=product',
    );
  });
});
