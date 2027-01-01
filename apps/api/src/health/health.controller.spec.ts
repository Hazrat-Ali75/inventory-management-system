import { ServiceUnavailableException } from '@nestjs/common';
import { HealthController } from './health.controller';
import type { DbService } from '../db/db.service';

describe('HealthController', () => {
  it('returns ok when database is reachable', async () => {
    const dbService = {
      checkConnection: jest.fn().mockResolvedValue(true),
    } as unknown as DbService;

    const controller = new HealthController(dbService);
    const result = await controller.getHealth();

    expect(result.status).toBe('ok');
    expect(result.database).toBe('up');
    expect(typeof result.timestamp).toBe('string');
  });

  it('throws 503 when database is unreachable', async () => {
    const dbService = {
      checkConnection: jest.fn().mockResolvedValue(false),
    } as unknown as DbService;

    const controller = new HealthController(dbService);

    await expect(controller.getHealth()).rejects.toBeInstanceOf(
      ServiceUnavailableException,
    );
  });
});
