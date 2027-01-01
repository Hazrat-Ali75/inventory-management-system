import { ExecutionContext, HttpException, HttpStatus } from '@nestjs/common';
import { LoginRateLimitGuard } from './login-rate-limit.guard';

function makeLoginContext(ip: string, email: string) {
  const headers: Record<string, string> = {};
  const ctx = {
    switchToHttp: () => ({
      getRequest: () => ({
        ip,
        headers: {},
        body: { email },
      }),
      getResponse: () => ({
        setHeader: (name: string, val: string) => {
          headers[name] = val;
        },
      }),
    }),
  } as unknown as ExecutionContext;
  return { ctx, headers };
}

describe('LoginRateLimitGuard', () => {
  const originalMax = process.env.LOGIN_RATE_LIMIT_MAX;
  const originalWindow = process.env.LOGIN_RATE_LIMIT_WINDOW_MS;

  beforeEach(() => {
    process.env.LOGIN_RATE_LIMIT_MAX = '3';
    process.env.LOGIN_RATE_LIMIT_WINDOW_MS = '60000';
  });

  afterEach(() => {
    if (originalMax === undefined) delete process.env.LOGIN_RATE_LIMIT_MAX;
    else process.env.LOGIN_RATE_LIMIT_MAX = originalMax;

    if (originalWindow === undefined)
      delete process.env.LOGIN_RATE_LIMIT_WINDOW_MS;
    else process.env.LOGIN_RATE_LIMIT_WINDOW_MS = originalWindow;
  });

  it('blocks requests exceeding the configured attempt limit with 429', () => {
    const guard = new LoginRateLimitGuard();
    const { ctx, headers } = makeLoginContext(
      '127.0.0.1',
      'admin@inventory.local',
    );

    expect(guard.canActivate(ctx)).toBe(true);
    expect(guard.canActivate(ctx)).toBe(true);
    expect(guard.canActivate(ctx)).toBe(true);

    try {
      guard.canActivate(ctx);
      fail('Expected 429 HttpException');
    } catch (error) {
      expect(error).toBeInstanceOf(HttpException);
      expect((error as HttpException).getStatus()).toBe(
        HttpStatus.TOO_MANY_REQUESTS,
      );
      expect(headers['Retry-After']).toBeDefined();
    }
  });

  it('isolates rate limits per email and IP', () => {
    const guard = new LoginRateLimitGuard();
    const first = makeLoginContext('10.0.0.1', 'a@inventory.local');
    const second = makeLoginContext('10.0.0.1', 'b@inventory.local');

    expect(guard.canActivate(first.ctx)).toBe(true);
    expect(guard.canActivate(first.ctx)).toBe(true);
    expect(guard.canActivate(first.ctx)).toBe(true);
    expect(() => guard.canActivate(first.ctx)).toThrow(HttpException);

    expect(guard.canActivate(second.ctx)).toBe(true);
  });
});
