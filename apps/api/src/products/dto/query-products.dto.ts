import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';

export const PRODUCT_STOCK_STATUSES = ['in', 'low', 'out'] as const;
export type ProductStockStatus = (typeof PRODUCT_STOCK_STATUSES)[number];

export const PRODUCT_SORT_OPTIONS = [
  'name',
  '-name',
  'sku',
  '-sku',
  'price',
  '-price',
  'quantity',
  '-quantity',
  'createdAt',
  '-createdAt',
] as const;
export type ProductSortOption = (typeof PRODUCT_SORT_OPTIONS)[number];

export class QueryProductsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Search by product name or SKU' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filter by category ID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filter by supplier ID' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: PRODUCT_STOCK_STATUSES })
  @IsOptional()
  @IsIn(PRODUCT_STOCK_STATUSES)
  stockStatus?: ProductStockStatus;

  @ApiPropertyOptional({
    type: Boolean,
    default: false,
    description: 'Include archived products in results',
  })
  @IsOptional()
  @Transform(({ obj, key }) => {
    const raw = (obj as Record<string, unknown>)[key];
    if (raw === 'true' || raw === true) return true;
    if (raw === 'false' || raw === false) return false;
    return raw;
  })
  @IsBoolean()
  includeArchived?: boolean;

  @ApiPropertyOptional({
    enum: PRODUCT_SORT_OPTIONS,
    default: '-createdAt',
  })
  @IsOptional()
  @IsIn(PRODUCT_SORT_OPTIONS)
  sort?: ProductSortOption;
}
