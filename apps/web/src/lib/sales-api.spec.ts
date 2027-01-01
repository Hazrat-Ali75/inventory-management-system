import { SALES_ORDER_STATUS_META, salesApi } from './sales-api';

describe('sales-api helpers', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('defines labels and styles for all sales order statuses', () => {
    const statuses = ['draft', 'confirmed', 'cancelled'] as const;
    for (const status of statuses) {
      expect(SALES_ORDER_STATUS_META[status].label).toBeTruthy();
      expect(SALES_ORDER_STATUS_META[status].className).toBeTruthy();
    }
  });

  it('calls confirm and invoice endpoints with expected HTTP methods', async () => {
    const mockFetch = jest
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          id: 'so-1',
          status: 'confirmed',
          invoiceNumber: 'INV-2026-000001',
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          salesOrderId: 'so-1',
          invoiceNumber: 'INV-2026-000001',
          isVoid: false,
        }),
      });
    global.fetch = mockFetch as unknown as typeof fetch;

    await salesApi.confirm('so-1');
    await salesApi.getInvoice('so-1');

    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(mockFetch.mock.calls[0][0]).toContain('/sales-orders/so-1/confirm');
    expect(mockFetch.mock.calls[0][1].method).toBe('POST');
    expect(mockFetch.mock.calls[1][0]).toContain('/sales-orders/so-1/invoice');
    expect(mockFetch.mock.calls[1][1].method).toBe('GET');
  });
});
