import {
  createReceiptIdempotencyKey,
  PURCHASE_ORDER_STATUS_META,
  purchasesApi,
} from './purchases-api';

describe('purchases-api helpers', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('defines labels and styles for all purchase order statuses', () => {
    const statuses = [
      'draft',
      'ordered',
      'partly_received',
      'received',
      'closed',
      'cancelled',
    ] as const;

    for (const status of statuses) {
      expect(PURCHASE_ORDER_STATUS_META[status].label).toBeTruthy();
      expect(PURCHASE_ORDER_STATUS_META[status].className).toBeTruthy();
    }
  });

  it('generates distinct idempotency keys prefixed with rcpt-', () => {
    const k1 = createReceiptIdempotencyKey();
    const k2 = createReceiptIdempotencyKey();
    expect(k1.startsWith('rcpt-')).toBe(true);
    expect(k2.startsWith('rcpt-')).toBe(true);
    expect(k1).not.toBe(k2);
  });

  it('sends Idempotency-Key header and payload on receive()', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        order: { id: 'po-1', status: 'partly_received' },
        receipt: { id: 'r-1', idempotencyKey: 'rcpt-test-123' },
        idempotentReplay: false,
      }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    await purchasesApi.receive('po-1', {
      idempotencyKey: 'rcpt-test-123',
      items: [{ productId: 'prod-1', quantity: 6 }],
    });

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/purchase-orders/po-1/receive');
    expect(init.method).toBe('POST');
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe(
      'rcpt-test-123',
    );
  });
});
