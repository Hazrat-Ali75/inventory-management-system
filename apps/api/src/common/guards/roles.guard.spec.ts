import { ExecutionContext, ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '../../db/schema';
import { RolesGuard } from './roles.guard';

function makeContext(role?: UserRole): ExecutionContext {
  return {
    getHandler: () => ({}),
    getClass: () => ({}),
    switchToHttp: () => ({
      getRequest: () => ({
        user: role
          ? {
              id: 'u-1',
              name: 'Test User',
              email: 'test@inventory.local',
              role,
              isActive: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            }
          : undefined,
      }),
    }),
  } as unknown as ExecutionContext;
}

describe('RolesGuard', () => {
  it('allows any authenticated user when no @Roles metadata is set', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(undefined),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);
    expect(guard.canActivate(makeContext('staff'))).toBe(true);
  });

  it('allows matching role and rejects non-matching roles with 403', () => {
    const reflector = {
      getAllAndOverride: jest.fn().mockReturnValue(['admin', 'manager']),
    } as unknown as Reflector;

    const guard = new RolesGuard(reflector);

    expect(guard.canActivate(makeContext('admin'))).toBe(true);
    expect(guard.canActivate(makeContext('manager'))).toBe(true);
    expect(() => guard.canActivate(makeContext('staff'))).toThrow(
      ForbiddenException,
    );
    expect(() => guard.canActivate(makeContext(undefined))).toThrow(
      ForbiddenException,
    );
  });
});
