import { ApiError, getApiBaseUrl, getApiOrigin } from './api-client';

describe('api-client helpers', () => {
  const originalApiUrl = process.env.NEXT_PUBLIC_API_URL;

  afterEach(() => {
    if (originalApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_API_URL;
    } else {
      process.env.NEXT_PUBLIC_API_URL = originalApiUrl;
    }
  });

  it('uses default localhost API URL when env var is unset', () => {
    delete process.env.NEXT_PUBLIC_API_URL;
    expect(getApiBaseUrl()).toBe('http://localhost:3001/api/v1');
    expect(getApiOrigin()).toBe('http://localhost:3001');
  });

  it('strips trailing slash from NEXT_PUBLIC_API_URL', () => {
    process.env.NEXT_PUBLIC_API_URL = 'https://api.example.com/api/v1/';
    expect(getApiBaseUrl()).toBe('https://api.example.com/api/v1');
    expect(getApiOrigin()).toBe('https://api.example.com');
  });

  it('preserves structured metadata in ApiError', () => {
    const err = new ApiError({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Insufficient stock',
      details: { available: 0 },
    });

    expect(err.statusCode).toBe(409);
    expect(err.code).toBe('CONFLICT');
    expect(err.message).toBe('Insufficient stock');
    expect(err.details).toEqual({ available: 0 });
  });
});
