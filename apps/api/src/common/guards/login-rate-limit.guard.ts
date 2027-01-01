import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import type { Response } from 'express';
import { extractClientIp, type RequestWithUser } from '../auth/auth.types';

const DEFAULT_WINDOW_MS = 15 * 60 * 1000;
const DEFAULT_MAX_ATTEMPTS = 20;

@Injectable()
export class LoginRateLimitGuard implements CanActivate {
  private readonly attempts = new Map<string, number[]>();
  private readonly windowMs: number;
  private readonly maxAttempts: number;

  constructor() {
    const configuredMax = Number.parseInt(
      process.env.LOGIN_RATE_LIMIT_MAX ?? '',
      10,
    );
    const configuredWindowMs = Number.parseInt(
      process.env.LOGIN_RATE_LIMIT_WINDOW_MS ?? '',
      10,
    );

    this.maxAttempts =
      Number.isInteger(configuredMax) && configuredMax > 0
        ? configuredMax
        : DEFAULT_MAX_ATTEMPTS;
    this.windowMs =
      Number.isInteger(configuredWindowMs) && configuredWindowMs > 0
        ? configuredWindowMs
        : DEFAULT_WINDOW_MS;
  }

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<RequestWithUser>();
    const response = context.switchToHttp().getResponse<Response>();

    const ip = extractClientIp(request) ?? 'unknown';
    const emailRaw =
      typeof request.body?.email === 'string'
        ? request.body.email.trim().toLowerCase()
        : '';
    const key = `${ip}:${emailRaw}`;

    const now = Date.now();
    const cutoff = now - this.windowMs;
    const recent = (this.attempts.get(key) ?? []).filter((ts) => ts > cutoff);

    if (recent.length >= this.maxAttempts) {
      const oldestInWindow = recent[0];
      const retryAfterSeconds = Math.max(
        1,
        Math.ceil((oldestInWindow + this.windowMs - now) / 1000),
      );
      response.setHeader('Retry-After', String(retryAfterSeconds));

      throw new HttpException(
        {
          code: 'TOO_MANY_REQUESTS',
          message: 'Too many login attempts. Please try again later.',
          details: { retryAfterSeconds },
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    recent.push(now);
    this.attempts.set(key, recent);
    return true;
  }

  reset(): void {
    this.attempts.clear();
  }
}
