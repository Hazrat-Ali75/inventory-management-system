import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  ApiCookieAuth,
  ApiHeader,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  extractClientIp,
  type AuthenticatedUser,
  type RequestWithUser,
} from '../common/auth/auth.types';
import { CurrentUser } from '../common/auth/current-user.decorator';
import { Roles } from '../common/auth/roles.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { CreatePurchaseOrderDto } from './dto/create-purchase-order.dto';
import { QueryPurchaseOrdersDto } from './dto/query-purchase-orders.dto';
import { ReceivePurchaseOrderDto } from './dto/receive-purchase-order.dto';
import { UpdatePurchaseOrderDto } from './dto/update-purchase-order.dto';
import { PurchasesService } from './purchases.service';
import type {
  PurchaseOrderDetailResponse,
  PurchaseOrderListItem,
  ReceivePurchaseOrderResponse,
} from './purchases.types';

@ApiTags('Purchases')
@ApiCookieAuth('access_token')
@Controller('purchase-orders')
export class PurchasesController {
  constructor(private readonly purchasesService: PurchasesService) {}

  @Get()
  @ApiOperation({
    summary:
      'List purchase orders with search, status, supplier filter, and pagination (Admin, Manager; Staff see open orders without costs)',
  })
  async findAll(
    @Query() query: QueryPurchaseOrdersDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<PurchaseOrderListItem>> {
    return this.purchasesService.findAll(query, actor);
  }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({
    summary: 'Create a draft purchase order (Admin, Manager)',
  })
  async create(
    @Body() dto: CreatePurchaseOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.create(dto, actor, extractClientIp(req));
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get purchase order details, line items, and goods receipt history (Staff see non-draft orders without costs)',
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.findOne(id, actor);
  }

  @Patch(':id')
  @Roles('admin', 'manager')
  @ApiOperation({
    summary: 'Update a draft purchase order supplier or line items (Admin, Manager)',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePurchaseOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.update(id, dto, actor, extractClientIp(req));
  }

  @Post(':id/order')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send a draft purchase order to supplier (Admin, Manager)',
  })
  async order(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.order(id, actor, extractClientIp(req));
  }

  @Post(':id/cancel')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Cancel a draft or ordered purchase order (Admin, Manager)',
  })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.cancel(id, actor, extractClientIp(req));
  }

  @Post(':id/close')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Close a partly received purchase order to stop waiting for remaining items (Admin, Manager)',
  })
  async close(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<PurchaseOrderDetailResponse> {
    return this.purchasesService.close(id, actor, extractClientIp(req));
  }

  @Post(':id/receive')
  @HttpCode(HttpStatus.OK)
  @ApiHeader({
    name: 'Idempotency-Key',
    required: false,
    description:
      'Idempotency key preventing duplicate stock receipts (may also be supplied in body.idempotencyKey).',
  })
  @ApiOperation({
    summary:
      'Receive purchased goods fully or partly with idempotency protection (All roles)',
  })
  async receive(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReceivePurchaseOrderDto,
    @Headers('idempotency-key') idempotencyKeyHeader: string | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<ReceivePurchaseOrderResponse> {
    return this.purchasesService.receive(
      id,
      dto,
      idempotencyKeyHeader,
      actor,
      extractClientIp(req),
    );
  }
}
