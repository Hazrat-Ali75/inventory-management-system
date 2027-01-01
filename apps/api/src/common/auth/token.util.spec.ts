import {
  hashToken,
  parseDurationToSeconds,
  signJwt,
  verifyJwt,
} from './token.util';

describe('token.util', () => {
  const secret = 'test-secret-that-is-definitely-at-least-32-chars';

  describe('parseDurationToSeconds', () => {
    it('parses seconds, minutes, hours, and days', () => {
      expect(parseDurationToSeconds('45')).toBe(45);
      expect(parseDurationToSeconds('30s')).toBe(30);
      expect(parseDurationToSeconds('15m')).toBe(900);
      expect(parseDurationToSeconds('2h')).toBe(7200);
      expect(parseDurationToSeconds('7d')).toBe(604800);
    });

    it('rejects invalid duration strings', () => {
      expect(() => parseDurationToSeconds('0m')).toThrow();
      expect(() => parseDurationToSeconds('abc')).toThrow();
      expect(() => parseDurationToSeconds('-5m')).toThrow();
    });
  });

  describe('signJwt and verifyJwt', () => {
    it('signs and verifies a valid access token', () => {
      const now = 1_700_000_000_000;
      const signed = signJwt(
        { sub: 'user-1', role: 'admin', type: 'access' },
        secret,
        900,
        now,
      );

      const verified = verifyJwt(signed.token, secret, 'access', now + 60_000);
      expect(verified).not.toBeNull();
      expect(verified?.sub).toBe('user-1');
      expect(verified?.role).toBe('admin');
      expect(verified?.type).toBe('access');
      expect(verified?.jti).toBe(signed.jti);
    });

    it('rejects a token verified with the wrong secret', () => {
      const now = 1_700_000_000_000;
      const signed = signJwt(
        { sub: 'user-1', role: 'staff', type: 'access' },
        secret,
        900,
        now,
      );

      expect(verifyJwt(signed.token, 'wrong-secret', 'access', now)).toBeNull();
    });

    it('rejects a token with mismatched token type', () => {
      const now = 1_700_000_000_000;
      const signed = signJwt(
        { sub: 'user-1', role: 'manager', type: 'refresh' },
        secret,
        3600,
        now,
      );

      expect(verifyJwt(signed.token, secret, 'access', now)).toBeNull();
    });

    it('rejects an expired token', () => {
      const now = 1_700_000_000_000;
      const signed = signJwt(
        { sub: 'user-1', role: 'admin', type: 'access' },
        secret,
        60,
        now,
      );

      expect(
        verifyJwt(signed.token, secret, 'access', now + 61_000),
      ).toBeNull();
    });

    it('rejects a tampered token payload', () => {
      const now = 1_700_000_000_000;
      const signed = signJwt(
        { sub: 'user-1', role: 'staff', type: 'access' },
        secret,
        900,
        now,
      );

      const [header, , sig] = signed.token.split('.');
      const forgedPayload = Buffer.from(
        JSON.stringify({
          sub: 'user-1',
          role: 'admin',
          type: 'access',
          jti: signed.jti,
          iat: Math.floor(now / 1000),
          exp: Math.floor(now / 1000) + 900,
        }),
      ).toString('base64url');

      expect(
        verifyJwt(`${header}.${forgedPayload}.${sig}`, secret, 'access', now),
      ).toBeNull();
    });
  });

  describe('hashToken', () => {
    it('produces deterministic SHA-256 hex hashes', () => {
      const h1 = hashToken('token-abc');
      const h2 = hashToken('token-abc');
      const h3 = hashToken('token-xyz');

      expect(h1).toHaveLength(64);
      expect(h1).toBe(h2);
      expect(h1).not.toBe(h3);
    });
  });
});
