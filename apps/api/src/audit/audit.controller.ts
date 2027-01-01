import { Controller, Get, Query } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/auth/roles.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { AuditService } from './audit.service';
import type { AuditLogItem } from './audit.types';
import { QueryAuditLogsDto } from './dto/query-audit-logs.dto';

@ApiTags('Audit')
@ApiCookieAuth('access_token')
@Roles('admin')
@Controller('audit-logs')
export class AuditController {
  constructor(private readonly auditService: AuditService) {}

  @Get()
  @ApiOperation({
    summary: 'List immutable audit log entries with user, entity, action, and date filters (Admin only)',
  })
  async findAll(
    @Query() query: QueryAuditLogsDto,
  ): Promise<PaginatedResponse<AuditLogItem>> {
    return this.auditService.findAll(query);
  }
}
