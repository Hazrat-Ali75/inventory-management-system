import { parseEnvConfig } from './env.config';

describe('parseEnvConfig', () => {
  const baseEnv = {
    DATABASE_URL:
      'postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require',
  };

  it('parses valid defaults', () => {
    const config = parseEnvConfig(baseEnv);
    expect(config.nodeEnv).toBe('development');
    expect(config.port).toBe(3001);
    expect(config.databaseUrl).toBe(baseEnv.DATABASE_URL);
    expect(config.corsOrigin).toBe('http://localhost:3000');
  });

  it('throws when DATABASE_URL is missing', () => {
    expect(() => parseEnvConfig({})).toThrow('DATABASE_URL is required.');
  });

  it('throws on invalid port', () => {
    expect(() =>
      parseEnvConfig({ ...baseEnv, API_PORT: '99999' }),
    ).toThrow('Invalid API_PORT');
  });

  it('enforces strong JWT secrets in production', () => {
    expect(() =>
      parseEnvConfig({
        ...baseEnv,
        NODE_ENV: 'production',
        JWT_ACCESS_SECRET: 'short',
        JWT_REFRESH_SECRET: 'short',
      }),
    ).toThrow('at least 32 characters');
  });

  it('parses cookieSameSite, cookieDomain, and trustProxy defaults and overrides', () => {
    const devConfig = parseEnvConfig(baseEnv);
    expect(devConfig.cookieSameSite).toBe('lax');
    expect(devConfig.cookieDomain).toBeUndefined();
    expect(devConfig.trustProxy).toBe(false);

    const prodConfig = parseEnvConfig({
      ...baseEnv,
      NODE_ENV: 'production',
      JWT_ACCESS_SECRET: 'a'.repeat(32),
      JWT_REFRESH_SECRET: 'b'.repeat(32),
      COOKIE_SAME_SITE: 'none',
      COOKIE_DOMAIN: 'example.com',
    });
    expect(prodConfig.cookieSameSite).toBe('none');
    expect(prodConfig.cookieDomain).toBe('example.com');
    expect(prodConfig.trustProxy).toBe(true);

    expect(() =>
      parseEnvConfig({ ...baseEnv, COOKIE_SAME_SITE: 'invalid' }),
    ).toThrow('Invalid COOKIE_SAME_SITE');
  });
});
