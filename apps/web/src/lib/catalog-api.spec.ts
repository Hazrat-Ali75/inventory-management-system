import { categoriesApi } from './catalog-api';

describe('catalog-api categoriesApi', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('sends DELETE /categories/:id on remove()', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    });
    global.fetch = mockFetch as unknown as typeof fetch;

    const result = await categoriesApi.remove('cat-123');

    expect(result).toEqual({ success: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0] as [string, RequestInit];
    expect(url).toContain('/categories/cat-123');
    expect(init.method).toBe('DELETE');
  });
});
