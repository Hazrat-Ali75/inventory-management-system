import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { SalesOrderItemInputDto } from './sales-order-item.dto';

export class UpdateSalesOrderDto {
  @ApiPropertyOptional({ example: 'Rahim Traders Ltd.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(1)
  @MaxLength(255)
  customerName?: string;

  @ApiPropertyOptional({ example: '01712345678', nullable: true })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === null) return null;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      return trimmed.length === 0 ? null : trimmed;
    }
    return value;
  })
  @IsString()
  @MaxLength(50)
  customerPhone?: string | null;

  @ApiPropertyOptional({ type: [SalesOrderItemInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesOrderItemInputDto)
  items?: SalesOrderItemInputDto[];
}
