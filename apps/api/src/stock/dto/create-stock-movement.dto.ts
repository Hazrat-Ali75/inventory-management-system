import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
  MinLength,
  NotEquals,
} from 'class-validator';

export const MANUAL_STOCK_MOVEMENT_TYPES = [
  'manual_in',
  'manual_out',
  'adjustment',
] as const;

export type ManualStockMovementType =
  (typeof MANUAL_STOCK_MOVEMENT_TYPES)[number];

export class CreateStockMovementDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  productId!: string;

  @ApiProperty({
    enum: MANUAL_STOCK_MOVEMENT_TYPES,
    example: 'manual_in',
    description:
      'manual_in (positive qty), manual_out (positive qty removed), or adjustment (signed non-zero qty, Admin/Manager only)',
  })
  @IsIn(MANUAL_STOCK_MOVEMENT_TYPES)
  type!: ManualStockMovementType;

  @ApiProperty({
    example: 10,
    description:
      'Positive integer for manual_in and manual_out; signed non-zero integer (+ or -) for adjustment',
  })
  @Type(() => Number)
  @IsInt()
  @NotEquals(0, { message: 'quantity must not be 0' })
  quantity!: number;

  @ApiPropertyOptional({
    example: 1200,
    description:
      'Optional unit cost for manual_in (Admin/Manager only); recalculates weighted average cost',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0)
  unitCost?: number;

  @ApiProperty({ example: 'Opening balance' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(500)
  reason!: string;
}
