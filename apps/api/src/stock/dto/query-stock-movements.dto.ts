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
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { stockMovementTypeEnum, type StockMovementType } from '../../db/schema';

export class QueryStockMovementsDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Filter by product ID' })
  @IsOptional()
  @IsUUID()
  productId?: string;

  @ApiPropertyOptional({ enum: stockMovementTypeEnum.enumValues })
  @IsOptional()
  @IsIn(stockMovementTypeEnum.enumValues)
  type?: StockMovementType;

  @ApiPropertyOptional({ format: 'uuid', description: 'Filter by actor user ID' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ description: 'Search by product name, SKU, or reason' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ description: 'Start ISO date/timestamp (inclusive)' })
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ description: 'End ISO date/timestamp (inclusive)' })
  @IsOptional()
  @IsISO8601()
  to?: string;
}
