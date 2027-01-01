import { ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { AuthenticatedUser } from '../common/auth/auth.types';
import type { DbService } from '../db/db.service';
import { CategoriesService } from './categories.service';

describe('CategoriesService.remove', () => {
  const actor: AuthenticatedUser = {
    id: 'user-1',
    name: 'Admin User',
    email: 'admin@inventory.local',
    role: 'admin',
    isActive: true,
    createdAt: new Date('2026-12-27T00:00:00.000Z'),
    updatedAt: new Date('2026-12-27T00:00:00.000Z'),
  };

  function createService(options: {
    existing?: Array<{ id: string; name: string }>;
    productCount?: number;
    deleteError?: unknown;
  }) {
    const existing = options.existing ?? [];
    const productCount = options.productCount ?? 0;

    let selectCall = 0;
    const deleteWhere = options.deleteError
      ? jest.fn().mockRejectedValue(options.deleteError)
      : jest.fn().mockResolvedValue(undefined);

    const tx = {
      select: jest.fn(() => {
        selectCall += 1;
        if (selectCall === 1) {
          return {
            from: () => ({
              where: () => ({
                limit: jest.fn().mockResolvedValue(existing),
              }),
            }),
          };
        }
        return {
          from: () => ({
            where: jest.fn().mockResolvedValue([{ productCount }]),
          }),
        };
      }),
      delete: jest.fn(() => ({
        where: deleteWhere,
      })),
    };

    const dbService = {
      db: {
        transaction: jest.fn(async (cb: (client: typeof tx) => unknown) =>
          cb(tx),
        ),
      },
    } as unknown as DbService;

    const auditService = {
      log: jest.fn().mockResolvedValue(undefined),
    } as unknown as AuditService;

    return {
      service: new CategoriesService(dbService, auditService),
      tx,
      deleteWhere,
      auditService,
    };
  }

  it('deletes an unused category and writes a category.deleted audit entry', async () => {
    const { service, deleteWhere, auditService } = createService({
      existing: [{ id: 'cat-1', name: 'Unused' }],
      productCount: 0,
    });

    const result = await service.remove('cat-1', actor, '127.0.0.1');

    expect(result).toEqual({ success: true });
    expect(deleteWhere).toHaveBeenCalledTimes(1);
    expect(auditService.log).toHaveBeenCalledWith(
      {
        userId: 'user-1',
        action: 'category.deleted',
        entityType: 'category',
        entityId: 'cat-1',
        before: { id: 'cat-1', name: 'Unused' },
        after: null,
        ip: '127.0.0.1',
      },
      expect.any(Object),
    );
  });

  it('throws CATEGORY_NOT_FOUND when the category does not exist', async () => {
    const { service, auditService } = createService({ existing: [] });

    await expect(
      service.remove('missing-cat', actor, null),
    ).rejects.toThrow(NotFoundException);
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('throws CATEGORY_IN_USE when products are still assigned to the category', async () => {
    const { service, deleteWhere, auditService } = createService({
      existing: [{ id: 'cat-1', name: 'Electronics' }],
      productCount: 3,
    });

    await expect(service.remove('cat-1', actor, null)).rejects.toMatchObject({
      response: {
        code: 'CATEGORY_IN_USE',
        details: { id: 'cat-1', productCount: 3 },
      },
    });
    expect(deleteWhere).not.toHaveBeenCalled();
    expect(auditService.log).not.toHaveBeenCalled();
  });

  it('maps PostgreSQL foreign-key violation 23503 to CATEGORY_IN_USE', async () => {
    const { service, auditService } = createService({
      existing: [{ id: 'cat-1', name: 'Racing Category' }],
      productCount: 0,
      deleteError: { cause: { code: '23503' } },
    });

    await expect(service.remove('cat-1', actor, null)).rejects.toThrow(
      ConflictException,
    );
    expect(auditService.log).not.toHaveBeenCalled();
  });
});
