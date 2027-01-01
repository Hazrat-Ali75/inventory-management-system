import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import { verifyPassword } from '../common/auth/password.util';
import {
  hashToken,
  parseDurationToSeconds,
  signJwt,
  verifyJwt,
} from '../common/auth/token.util';
import type { AppConfig } from '../common/config/env.config';
import {
  ACCESS_TOKEN_COOKIE,
  REFRESH_TOKEN_COOKIE,
} from '../common/guards/jwt-auth.guard';
import { DbService } from '../db/db.service';
import { refreshTokens, users } from '../db/schema';
import type { LoginDto } from './dto/login.dto';

export interface AuthSessionResult {
  user: AuthenticatedUser;
  accessToken: string;
  refreshToken: string;
  accessMaxAgeMs: number;
  refreshMaxAgeMs: number;
}

const REFRESH_COOKIE_PATH = '/api/v1/auth';

@Injectable()
export class AuthService {
  private readonly accessSecret: string;
  private readonly refreshSecret: string;
  private readonly accessTtlSeconds: number;
  private readonly refreshTtlSeconds: number;
  private readonly cookieSameSite: 'lax' | 'strict' | 'none';
  private readonly cookieSecure: boolean;
  private readonly cookieDomain?: string;

  constructor(
    private readonly configService: ConfigService<AppConfig, true>,
    private readonly dbService: DbService,
    private readonly auditService: AuditService,
  ) {
    this.accessSecret = this.configService.get('jwtAccessSecret', {
      infer: true,
    });
    this.refreshSecret = this.configService.get('jwtRefreshSecret', {
      infer: true,
    });
    this.accessTtlSeconds = parseDurationToSeconds(
      this.configService.get('jwtAccessTtl', { infer: true }),
    );
    this.refreshTtlSeconds = parseDurationToSeconds(
      this.configService.get('jwtRefreshTtl', { infer: true }),
    );
    this.cookieSameSite = this.configService.get('cookieSameSite', {
      infer: true,
    });
    this.cookieSecure = this.configService.get('cookieSecure', {
      infer: true,
    });
    this.cookieDomain = this.configService.get('cookieDomain', {
      infer: true,
    });
  }

  async login(dto: LoginDto, ip: string | null): Promise<AuthSessionResult> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const [user] = await this.dbService.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        passwordHash: users.passwordHash,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(sql`lower(${users.email}) = ${normalizedEmail}`)
      .limit(1);

    if (!user) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
        details: null,
      });
    }

    const passwordValid = await verifyPassword(user.passwordHash, dto.password);
    if (!passwordValid) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
        details: null,
      });
    }

    if (!user.isActive) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_DEACTIVATED',
        message:
          'Your account has been deactivated. Contact an administrator.',
        details: null,
      });
    }

    const safeUser: AuthenticatedUser = {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    const access = signJwt(
      { sub: safeUser.id, role: safeUser.role, type: 'access' },
      this.accessSecret,
      this.accessTtlSeconds,
    );
    const refresh = signJwt(
      { sub: safeUser.id, role: safeUser.role, type: 'refresh' },
      this.refreshSecret,
      this.refreshTtlSeconds,
    );

    await this.dbService.db.transaction(async (tx) => {
      await tx.insert(refreshTokens).values({
        userId: safeUser.id,
        tokenHash: hashToken(refresh.token),
        expiresAt: refresh.expiresAt,
      });

      await this.auditService.log(
        {
          userId: safeUser.id,
          action: 'auth.login',
          entityType: 'user',
          entityId: safeUser.id,
          before: null,
          after: { email: safeUser.email, role: safeUser.role },
          ip,
        },
        tx,
      );
    });

    return {
      user: safeUser,
      accessToken: access.token,
      refreshToken: refresh.token,
      accessMaxAgeMs: access.maxAgeMs,
      refreshMaxAgeMs: refresh.maxAgeMs,
    };
  }

  async refresh(
    rawRefreshToken: string | undefined,
  ): Promise<AuthSessionResult> {
    if (!rawRefreshToken) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is missing.',
        details: null,
      });
    }

    const payload = verifyJwt(rawRefreshToken, this.refreshSecret, 'refresh');
    if (!payload) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is invalid or expired.',
        details: null,
      });
    }

    const tokenHash = hashToken(rawRefreshToken);

    const [stored] = await this.dbService.db
      .select({
        id: refreshTokens.id,
        userId: refreshTokens.userId,
        expiresAt: refreshTokens.expiresAt,
        revokedAt: refreshTokens.revokedAt,
      })
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);

    if (!stored) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token is not recognized.',
        details: null,
      });
    }

    const now = new Date();

    if (stored.revokedAt !== null) {
      await this.dbService.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, stored.userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Refresh token has already been used or revoked.',
        details: null,
      });
    }

    if (stored.expiresAt <= now) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Refresh token has expired.',
        details: null,
      });
    }

    const [user] = await this.dbService.db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        isActive: users.isActive,
        createdAt: users.createdAt,
        updatedAt: users.updatedAt,
      })
      .from(users)
      .where(eq(users.id, stored.userId))
      .limit(1);

    if (!user || !user.isActive) {
      await this.dbService.db
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(
            eq(refreshTokens.userId, stored.userId),
            isNull(refreshTokens.revokedAt),
          ),
        );

      throw new UnauthorizedException({
        code: 'ACCOUNT_DEACTIVATED',
        message: 'User account is inactive.',
        details: null,
      });
    }

    const access = signJwt(
      { sub: user.id, role: user.role, type: 'access' },
      this.accessSecret,
      this.accessTtlSeconds,
    );
    const nextRefresh = signJwt(
      { sub: user.id, role: user.role, type: 'refresh' },
      this.refreshSecret,
      this.refreshTtlSeconds,
    );

    const rotated = await this.dbService.db.transaction(async (tx) => {
      const revoked = await tx
        .update(refreshTokens)
        .set({ revokedAt: now })
        .where(
          and(eq(refreshTokens.id, stored.id), isNull(refreshTokens.revokedAt)),
        )
        .returning({ id: refreshTokens.id });

      if (revoked.length === 0) {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, user.id),
              isNull(refreshTokens.revokedAt),
            ),
          );
        return false;
      }

      await tx.insert(refreshTokens).values({
        userId: user.id,
        tokenHash: hashToken(nextRefresh.token),
        expiresAt: nextRefresh.expiresAt,
      });

      return true;
    });

    if (!rotated) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_REUSED',
        message: 'Refresh token has already been used or revoked.',
        details: null,
      });
    }

    return {
      user,
      accessToken: access.token,
      refreshToken: nextRefresh.token,
      accessMaxAgeMs: access.maxAgeMs,
      refreshMaxAgeMs: nextRefresh.maxAgeMs,
    };
  }

  async logout(
    user: AuthenticatedUser,
    rawRefreshToken: string | undefined,
    ip: string | null,
  ): Promise<{ success: true }> {
    const now = new Date();

    await this.dbService.db.transaction(async (tx) => {
      if (rawRefreshToken) {
        const tokenHash = hashToken(rawRefreshToken);
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, user.id),
              eq(refreshTokens.tokenHash, tokenHash),
              isNull(refreshTokens.revokedAt),
            ),
          );
      } else {
        await tx
          .update(refreshTokens)
          .set({ revokedAt: now })
          .where(
            and(
              eq(refreshTokens.userId, user.id),
              isNull(refreshTokens.revokedAt),
            ),
          );
      }

      await this.auditService.log(
        {
          userId: user.id,
          action: 'auth.logout',
          entityType: 'user',
          entityId: user.id,
          before: null,
          after: null,
          ip,
        },
        tx,
      );
    });

    return { success: true };
  }

  setAuthCookies(res: Response, session: AuthSessionResult): void {
    const baseCookieOptions = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      ...(this.cookieDomain ? { domain: this.cookieDomain } : {}),
    };

    res.cookie(ACCESS_TOKEN_COOKIE, session.accessToken, {
      ...baseCookieOptions,
      path: '/',
      maxAge: session.accessMaxAgeMs,
    });

    res.cookie(REFRESH_TOKEN_COOKIE, session.refreshToken, {
      ...baseCookieOptions,
      path: REFRESH_COOKIE_PATH,
      maxAge: session.refreshMaxAgeMs,
    });
  }

  clearAuthCookies(res: Response): void {
    const baseCookieOptions = {
      httpOnly: true,
      secure: this.cookieSecure,
      sameSite: this.cookieSameSite,
      ...(this.cookieDomain ? { domain: this.cookieDomain } : {}),
    };

    res.clearCookie(ACCESS_TOKEN_COOKIE, {
      ...baseCookieOptions,
      path: '/',
    });

    res.clearCookie(REFRESH_TOKEN_COOKIE, {
      ...baseCookieOptions,
      path: REFRESH_COOKIE_PATH,
    });
  }
}
