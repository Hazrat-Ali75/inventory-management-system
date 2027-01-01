import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  extractClientIp,
  type AuthenticatedUser,
  type RequestWithUser,
} from '../common/auth/auth.types';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { CreateStockMovementDto } from './dto/create-stock-movement.dto';
import { QueryStockMovementsDto } from './dto/query-stock-movements.dto';
import { StockService } from './stock.service';
import type {
  AppliedStockMovementResult,
  StockMovementListItem,
} from './stock.types';

@ApiTags('Stock')
@ApiCookieAuth('access_token')
@Controller('stock-movements')
export class StockController {
  constructor(private readonly stockService: StockService) {}

  @Get()
  @ApiOperation({
    summary:
      'List immutable stock movement history with product, type, user, and date filters (all roles)',
  })
  async findAll(
    @Query() query: QueryStockMovementsDto,
  ): Promise<PaginatedResponse<StockMovementListItem>> {
    return this.stockService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary:
      'Record manual stock in, stock out (all roles), or stock adjustment (Admin, Manager only)',
  })
  async create(
    @Body() dto: CreateStockMovementDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<AppliedStockMovementResult> {
    return this.stockService.createManualMovement(
      dto,
      actor,
      extractClientIp(req),
    );
  }
}
