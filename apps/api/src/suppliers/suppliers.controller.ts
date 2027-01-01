import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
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
import { Roles } from '../common/auth/roles.decorator';
import type { PaginatedResponse } from '../common/dto/pagination.dto';
import { CreateSupplierDto } from './dto/create-supplier.dto';
import { LinkSupplierProductDto } from './dto/link-supplier-product.dto';
import { QuerySuppliersDto } from './dto/query-suppliers.dto';
import { UpdateSupplierDto } from './dto/update-supplier.dto';
import {
  SuppliersService,
  type SupplierDetailResponse,
  type SupplierRecord,
} from './suppliers.service';

@ApiTags('Suppliers')
@ApiCookieAuth('access_token')
@Roles('admin', 'manager')
@Controller('suppliers')
export class SuppliersController {
  constructor(private readonly suppliersService: SuppliersService) {}

  @Get()
  @ApiOperation({ summary: 'List suppliers with search and pagination (Admin, Manager)' })
  async findAll(
    @Query() query: QuerySuppliersDto,
  ): Promise<PaginatedResponse<SupplierRecord>> {
    return this.suppliersService.findAll(query);
  }

  @Post()
  @ApiOperation({ summary: 'Create a supplier (Admin, Manager)' })
  async create(
    @Body() dto: CreateSupplierDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SupplierRecord> {
    return this.suppliersService.create(dto, actor, extractClientIp(req));
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get supplier profile, supplied products, and past purchase orders (Admin, Manager)',
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<SupplierDetailResponse> {
    return this.suppliersService.findOne(id);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Update supplier profile (Admin, Manager)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSupplierDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SupplierRecord> {
    return this.suppliersService.update(id, dto, actor, extractClientIp(req));
  }

  @Put(':id/products/:productId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Link a product to a supplier or update its last unit cost (Admin, Manager)',
  })
  async linkProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: LinkSupplierProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<{
    supplierId: string;
    productId: string;
    lastUnitCost: string | null;
  }> {
    return this.suppliersService.linkProduct(
      id,
      productId,
      dto,
      actor,
      extractClientIp(req),
    );
  }

  @Delete(':id/products/:productId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Remove a product-supplier link (Admin, Manager)',
  })
  async unlinkProduct(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('productId', ParseUUIDPipe) productId: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<{ success: true }> {
    return this.suppliersService.unlinkProduct(
      id,
      productId,
      actor,
      extractClientIp(req),
    );
  }

  @Post(':id/archive')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Archive a supplier (Admin, Manager)' })
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<SupplierRecord> {
    return this.suppliersService.archive(id, actor, extractClientIp(req));
  }
}
