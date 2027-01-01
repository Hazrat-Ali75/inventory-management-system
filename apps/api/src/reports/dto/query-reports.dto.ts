import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import {
  purchaseOrderStatusEnum,
  salesOrderStatusEnum,
  type PurchaseOrderStatus,
  type SalesOrderStatus,
} from '../../db/schema';

export type ReportFormat = 'json' | 'csv';

export class QueryLowStockDto {
  @ApiPropertyOptional({ enum: ['json', 'csv'], default: 'json' })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: ReportFormat;
}

export class QueryStockValueDto {
  @ApiPropertyOptional({ description: 'Search by product name or SKU' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: ['json', 'csv'], default: 'json' })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: ReportFormat;
}

export class QuerySalesReportDto {
  @ApiPropertyOptional({
    description: 'Include sales confirmed on or after this ISO date/timestamp',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Include sales confirmed on or before this ISO date/timestamp',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({
    enum: salesOrderStatusEnum.enumValues,
    default: 'confirmed',
  })
  @IsOptional()
  @IsIn(salesOrderStatusEnum.enumValues)
  status?: SalesOrderStatus;

  @ApiPropertyOptional({ enum: ['json', 'csv'], default: 'json' })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: ReportFormat;
}

export class QueryPurchasesReportDto {
  @ApiPropertyOptional({
    description: 'Include purchase orders on or after this ISO date/timestamp',
  })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({
    description: 'Include purchase orders on or before this ISO date/timestamp',
  })
  @IsOptional()
  @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ enum: purchaseOrderStatusEnum.enumValues })
  @IsOptional()
  @IsIn(purchaseOrderStatusEnum.enumValues)
  status?: PurchaseOrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @ApiPropertyOptional({ enum: ['json', 'csv'], default: 'json' })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format?: ReportFormat;
}
