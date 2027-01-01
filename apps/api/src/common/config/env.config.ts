export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  port: number;
  databaseUrl: string;
  corsOrigin: string;
  uploadDir: string;
  jwtAccessSecret: string;
  jwtRefreshSecret: string;
  jwtAccessTtl: string;
  jwtRefreshTtl: string;
  cookieSameSite: 'lax' | 'strict' | 'none';
  cookieSecure: boolean;
  cookieDomain?: string;
  trustProxy: boolean;
}

const VALID_NODE_ENVS = new Set(['development', 'test', 'production']);
const VALID_SAME_SITE = new Set(['lax', 'strict', 'none']);

export function parseEnvConfig(
  raw: Record<string, string | undefined>,
): AppConfig {
  const nodeEnv = (raw.NODE_ENV ?? 'development') as AppConfig['nodeEnv'];
  if (!VALID_NODE_ENVS.has(nodeEnv)) {
    throw new Error(
      `Invalid NODE_ENV "${String(raw.NODE_ENV)}". Expected development, test, or production.`,
    );
  }

  const portRaw = raw.API_PORT ?? raw.PORT ?? '3001';
  const port = Number.parseInt(portRaw, 10);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid API_PORT "${portRaw}". Expected an integer between 1 and 65535.`);
  }

  const databaseUrl =
    nodeEnv === 'test'
      ? (raw.TEST_DATABASE_URL ?? raw.DATABASE_URL ?? '')
      : (raw.DATABASE_URL ?? '');

  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required.');
  }

  const corsOrigin = raw.CORS_ORIGIN ?? 'http://localhost:3000';
  const uploadDir = raw.UPLOAD_DIR ?? '../../uploads';
  const jwtAccessSecret =
    raw.JWT_ACCESS_SECRET ?? 'dev-only-access-secret-change-in-production';
  const jwtRefreshSecret =
    raw.JWT_REFRESH_SECRET ?? 'dev-only-refresh-secret-change-in-production';

  if (nodeEnv === 'production') {
    if (jwtAccessSecret.length < 32 || jwtRefreshSecret.length < 32) {
      throw new Error(
        'JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be at least 32 characters in production.',
      );
    }
  }

  const cookieSameSiteRaw = (raw.COOKIE_SAME_SITE ?? 'lax').trim().toLowerCase();
  if (!VALID_SAME_SITE.has(cookieSameSiteRaw)) {
    throw new Error(
      `Invalid COOKIE_SAME_SITE "${String(raw.COOKIE_SAME_SITE)}". Expected lax, strict, or none.`,
    );
  }
  const cookieSameSite = cookieSameSiteRaw as AppConfig['cookieSameSite'];
  const cookieSecure =
    raw.COOKIE_SECURE !== undefined
      ? raw.COOKIE_SECURE.toLowerCase() === 'true'
      : nodeEnv === 'production' || cookieSameSite === 'none';
  const cookieDomain = raw.COOKIE_DOMAIN?.trim() || undefined;
  const trustProxy =
    raw.TRUST_PROXY !== undefined
      ? raw.TRUST_PROXY.toLowerCase() === 'true'
      : nodeEnv === 'production';

  return {
    nodeEnv,
    port,
    databaseUrl,
    corsOrigin,
    uploadDir,
    jwtAccessSecret,
    jwtRefreshSecret,
    jwtAccessTtl: raw.JWT_ACCESS_TTL ?? '15m',
    jwtRefreshTtl: raw.JWT_REFRESH_TTL ?? '7d',
    cookieSameSite,
    cookieSecure,
    cookieDomain,
    trustProxy,
  };
}

export function loadEnvConfig(): AppConfig {
  return parseEnvConfig(process.env);
}
