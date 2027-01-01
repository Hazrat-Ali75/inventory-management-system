import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { salesOrderStatusEnum, type SalesOrderStatus } from '../../db/schema';

export class QuerySalesOrdersDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Search by invoice number, customer name, or customer phone',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(100)
  q?: string;

  @ApiPropertyOptional({ enum: salesOrderStatusEnum.enumValues })
  @IsOptional()
  @IsIn(salesOrderStatusEnum.enumValues)
  status?: SalesOrderStatus;
}
