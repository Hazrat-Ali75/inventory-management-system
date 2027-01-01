import { AuditService, sanitizeAuditSnapshot } from './audit.service';
import type { DbService } from '../db/db.service';

describe('AuditService', () => {
  describe('sanitizeAuditSnapshot', () => {
    it('strips sensitive fields including nested secrets and formats dates', () => {
      const created = new Date('2026-12-27T12:00:00.000Z');
      const result = sanitizeAuditSnapshot({
        name: 'Ayesha',
        password: 'secret',
        passwordHash: '$argon2id$...',
        token_hash: 'deadbeef',
        nested: {
          role: 'manager',
          refreshToken: 'secret-refresh',
        },
        createdAt: created,
      });

      expect(result).toEqual({
        name: 'Ayesha',
        nested: { role: 'manager' },
        createdAt: '2026-12-27T12:00:00.000Z',
      });
    });

    it('returns null for null or undefined snapshots', () => {
      expect(sanitizeAuditSnapshot(null)).toBeNull();
      expect(sanitizeAuditSnapshot(undefined)).toBeNull();
    });
  });

  describe('log', () => {
    it('writes to a caller-provided transaction executor when passed', async () => {
      const returning = jest
        .fn()
        .mockResolvedValue([{ id: 'audit-1', createdAt: new Date() }]);
      const values = jest.fn().mockReturnValue({ returning });
      const insert = jest.fn().mockReturnValue({ values });

      const fakeTx = { insert } as unknown as Parameters<AuditService['log']>[1];
      const fakeDbService = {
        db: { insert: jest.fn() },
      } as unknown as DbService;

      const service = new AuditService(fakeDbService);
      const entry = await service.log(
        {
          userId: 'user-1',
          action: 'user.updated',
          entityType: 'user',
          entityId: 'user-2',
          before: { role: 'staff', passwordHash: 'hidden' },
          after: { role: 'manager' },
          ip: '127.0.0.1',
        },
        fakeTx,
      );

      expect(entry.id).toBe('audit-1');
      expect(fakeDbService.db.insert).not.toHaveBeenCalled();
      expect(values).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'user-1',
          action: 'user.updated',
          before: { role: 'staff' },
          after: { role: 'manager' },
          ip: '127.0.0.1',
        }),
      );
    });
  });
});
