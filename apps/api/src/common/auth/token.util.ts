import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { UserRole } from '../../db/schema';

export type JwtTokenType = 'access' | 'refresh';

export interface JwtBasePayload {
  sub: string;
  role: UserRole;
  type: JwtTokenType;
  jti: string;
  iat: number;
  exp: number;
}

export interface SignJwtInput {
  sub: string;
  role: UserRole;
  type: JwtTokenType;
}

export interface SignedJwtResult {
  token: string;
  jti: string;
  expiresAt: Date;
  maxAgeMs: number;
}

const DURATION_REGEX = /^(\d+)([smhd])?$/i;

export function parseDurationToSeconds(input: string): number {
  const trimmed = input.trim();
  const match = DURATION_REGEX.exec(trimmed);
  if (!match) {
    throw new Error(
      `Invalid duration "${input}". Expected format like 15m, 7d, 3600s, or integer seconds.`,
    );
  }

  const value = Number.parseInt(match[1], 10);
  const unit = (match[2] ?? 's').toLowerCase();

  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Duration must be a positive number: "${input}".`);
  }

  switch (unit) {
    case 's':
      return value;
    case 'm':
      return value * 60;
    case 'h':
      return value * 3600;
    case 'd':
      return value * 86400;
    default:
      throw new Error(`Unsupported duration unit "${unit}".`);
  }
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

function base64UrlDecode(input: string): string {
  return Buffer.from(input, 'base64url').toString('utf8');
}

function signSegment(signingInput: string, secret: string): string {
  return createHmac('sha256', secret).update(signingInput).digest('base64url');
}

export function signJwt(
  input: SignJwtInput,
  secret: string,
  ttlSeconds: number,
  nowMs: number = Date.now(),
): SignedJwtResult {
  const iat = Math.floor(nowMs / 1000);
  const exp = iat + ttlSeconds;
  const jti = randomUUID();

  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload: JwtBasePayload = {
    sub: input.sub,
    role: input.role,
    type: input.type,
    jti,
    iat,
    exp,
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signingInput = `${header}.${encodedPayload}`;
  const signature = signSegment(signingInput, secret);

  return {
    token: `${signingInput}.${signature}`,
    jti,
    expiresAt: new Date(exp * 1000),
    maxAgeMs: ttlSeconds * 1000,
  };
}

export function verifyJwt(
  token: string,
  secret: string,
  expectedType: JwtTokenType,
  nowMs: number = Date.now(),
): JwtBasePayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) {
    return null;
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts;
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    return null;
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSignature = signSegment(signingInput, secret);

  const actualBuf = Buffer.from(encodedSignature, 'utf8');
  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const header = JSON.parse(base64UrlDecode(encodedHeader)) as {
      alg?: string;
      typ?: string;
    };
    if (header.alg !== 'HS256') {
      return null;
    }

    const payload = JSON.parse(
      base64UrlDecode(encodedPayload),
    ) as Partial<JwtBasePayload>;

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.role !== 'string' ||
      typeof payload.jti !== 'string' ||
      typeof payload.exp !== 'number' ||
      typeof payload.iat !== 'number' ||
      payload.type !== expectedType
    ) {
      return null;
    }

    const nowSec = Math.floor(nowMs / 1000);
    if (payload.exp <= nowSec) {
      return null;
    }

    return payload as JwtBasePayload;
  } catch {
    return null;
  }
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
