import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import {
  purchaseOrderStatusEnum,
  type PurchaseOrderStatus,
} from '../../db/schema';

export class QueryPurchaseOrdersDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Search by purchase order number or supplier name',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: purchaseOrderStatusEnum.enumValues })
  @IsOptional()
  @IsIn(purchaseOrderStatusEnum.enumValues)
  status?: PurchaseOrderStatus;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional()
  @IsUUID()
  supplierId?: string;
}
