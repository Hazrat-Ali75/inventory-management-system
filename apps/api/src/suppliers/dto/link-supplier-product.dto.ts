import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsNumber, IsOptional, Min, ValidateIf } from 'class-validator';

export class LinkSupplierProductDto {
  @ApiPropertyOptional({
    example: 1150,
    nullable: true,
    description: 'Last quoted or purchased unit cost from this supplier',
  })
  @IsOptional()
  @ValidateIf((_obj, v) => v !== null)
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  lastUnitCost?: number | null;
}
