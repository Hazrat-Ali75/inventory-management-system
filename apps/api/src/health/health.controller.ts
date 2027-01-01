import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../common/auth/public.decorator';
import { DbService } from '../db/db.service';

export interface HealthCheckResponse {
  status: 'ok';
  database: 'up';
  timestamp: string;
}

@ApiTags('Health')
@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly dbService: DbService) {}

  @Get()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Check API and Neon PostgreSQL health' })
  @ApiOkResponse({
    description: 'Service and database are healthy',
    schema: {
      example: {
        status: 'ok',
        database: 'up',
        timestamp: '2026-12-27T16:30:00.000Z',
      },
    },
  })
  async getHealth(): Promise<HealthCheckResponse> {
    const dbHealthy = await this.dbService.checkConnection();
    if (!dbHealthy) {
      throw new ServiceUnavailableException({
        code: 'DATABASE_UNAVAILABLE',
        message: 'Database connectivity check failed.',
        details: { database: 'down' },
      });
    }

    return {
      status: 'ok',
      database: 'up',
      timestamp: new Date().toISOString(),
    };
  }
}
