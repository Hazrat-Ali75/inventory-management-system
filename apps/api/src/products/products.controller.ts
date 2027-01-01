import {
  BadRequestException,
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
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBody,
  ApiConsumes,
  ApiCookieAuth,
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
import { CreateProductDto } from './dto/create-product.dto';
import { QueryProductsDto } from './dto/query-products.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import {
  MAX_PRODUCT_IMAGE_BYTES,
  type UploadedImageFile,
} from './product-image.util';
import {
  ProductsService,
  type ProductDetailResponse,
  type ProductResponse,
  type ProductWithCost,
} from './products.service';

@ApiTags('Products')
@ApiCookieAuth('access_token')
@Controller('products')
export class ProductsController {
  constructor(private readonly productsService: ProductsService) {}

  @Get()
  @ApiOperation({
    summary:
      'List products with combined search, category, supplier, stock status, sort, and pagination (cost hidden for Staff)',
  })
  async findAll(
    @Query() query: QueryProductsDto,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<PaginatedResponse<ProductResponse>> {
    return this.productsService.findAll(query, actor);
  }

  @Post()
  @Roles('admin', 'manager')
  @ApiOperation({
    summary: 'Create a product starting at quantity 0 (Admin, Manager)',
  })
  async create(
    @Body() dto: CreateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<ProductWithCost> {
    return this.productsService.create(dto, actor, extractClientIp(req));
  }

  @Get(':id')
  @ApiOperation({
    summary:
      'Get product details, linked suppliers, and recent movement history (cost hidden for Staff)',
  })
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
  ): Promise<ProductDetailResponse> {
    return this.productsService.findOne(id, actor);
  }

  @Patch(':id')
  @Roles('admin', 'manager')
  @ApiOperation({ summary: 'Edit product fields (Admin, Manager)' })
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateProductDto,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<ProductWithCost> {
    return this.productsService.update(id, dto, actor, extractClientIp(req));
  }

  @Post(':id/image')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        file: { type: 'string', format: 'binary' },
      },
      required: ['file'],
    },
  })
  @ApiOperation({
    summary: 'Upload or replace a product photo (images only, max 2 MB)',
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_PRODUCT_IMAGE_BYTES,
        files: 1,
      },
      fileFilter: (_req, file, cb) => {
        if (!file.mimetype.startsWith('image/')) {
          cb(
            new BadRequestException({
              code: 'INVALID_IMAGE_TYPE',
              message: 'Only PNG, JPEG, WebP, and GIF images are allowed.',
              details: { mimetype: file.mimetype },
            }),
            false,
          );
          return;
        }
        cb(null, true);
      },
    }),
  )
  async uploadImage(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedImageFile | undefined,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<ProductWithCost> {
    return this.productsService.uploadImage(
      id,
      file,
      actor,
      extractClientIp(req),
    );
  }

  @Post(':id/archive')
  @Roles('admin', 'manager')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Archive a product (blocked if on an open purchase order; preserves history)',
  })
  async archive(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: RequestWithUser,
  ): Promise<ProductWithCost> {
    return this.productsService.archive(id, actor, extractClientIp(req));
  }
}
