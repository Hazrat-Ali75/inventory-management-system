import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiCookieAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  extractClientIp,
  type AuthenticatedUser,
  type RequestWithUser,
} from '../common/auth/auth.types';
import { CurrentUser } from '../common/auth/current-user.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { CreateSalesOrderDto } from './dto/create-sales-order.dto';
import { QuerySalesOrdersDto } from './dto/query-sales-orders.dto';
import { UpdateSalesOrderDto } from './dto/update-sales-order.dto';
import { SalesService } from './sales.service';
import type {
  SalesInvoiceResponse,
  SalesOrderDetailResponse,
  SalesOrderListItem,
} from './sales.types';

@ApiTags('Sales')
@ApiCookieAuth('access_token')
@Controller('sales-orders')
export class SalesController {
  constructor(private readonly salesService: SalesService) {}

  @Get()
  @ApiOperation({
    summary:
      'List sales orders with search, status filter, and pagination (All roles)',
  })
  async findAll(
    @Query() query: QuerySalesOrdersDto,
  ): Promise<PaginatedResponse<SalesOrderListItem>> {
    return this.salesService.findAll(query);
  }

  @Post()
  @ApiOperation({
    summary: 'Create a draft sales order (All roles)',
  })
  async create(
    @Body() dto: CreateSalesOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SalesOrderDetailResponse> {
    return this.salesService.create(dto, actor, extractClientIp(req));
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get sales order details and line items (All roles; cost fields omitted for Staff)',
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<SalesOrderDetailResponse> {
    return this.salesService.findOne(id, actor);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Edit a draft sales order customer details or line items (All roles)',
  })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSalesOrderDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SalesOrderDetailResponse> {
    return this.salesService.update(id, dto, actor, extractClientIp(req));
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Confirm a draft sales order, deduct stock atomically, and issue a sequential invoice number (All roles)',
  })
  async confirm(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SalesOrderDetailResponse> {
    return this.salesService.confirm(id, actor, extractClientIp(req));
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Cancel a sales order (Draft: all roles; Confirmed: Admin and Manager only, reverses stock and marks invoice void)',
  })
  async cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SalesOrderDetailResponse> {
    return this.salesService.cancel(id, actor, extractClientIp(req));
  }

  @Get(':id/invoice')
  @ApiOperation({
    summary:
      'Get printable invoice payload for a confirmed or voided sales order (All roles)',
  })
  async getInvoice(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SalesInvoiceResponse> {
    return this.salesService.getInvoice(id);
  }
}
