import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
  ValidateIf,
} from 'class-validator';

function trimNullable(value: unknown): unknown {
  if (value === null) return null;
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export class UpdateSupplierDto {
  @ApiPropertyOptional({ example: 'Dhaka Tech Distributors Ltd.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MinLength(2)
  @MaxLength(255)
  name?: string;

  @ApiPropertyOptional({ example: 'Kamrul Hasan', nullable: true })
  @IsOptional()
  @Transform(({ value }) => trimNullable(value))
  @ValidateIf((_obj, v) => v !== null)
  @IsString()
  @MaxLength(255)
  contactPerson?: string | null;

  @ApiPropertyOptional({ example: '+8801711000000', nullable: true })
  @IsOptional()
  @Transform(({ value }) => trimNullable(value))
  @ValidateIf((_obj, v) => v !== null)
  @IsString()
  @MaxLength(50)
  phone?: string | null;

  @ApiPropertyOptional({ example: 'sales@dhakatech.example', nullable: true })
  @IsOptional()
  @Transform(({ value }) => {
    const cleaned = trimNullable(value);
    return typeof cleaned === 'string' ? cleaned.toLowerCase() : cleaned;
  })
  @ValidateIf((_obj, v) => v !== null)
  @IsEmail()
  @MaxLength(255)
  email?: string | null;

  @ApiPropertyOptional({ example: '42 Motijheel C/A, Dhaka', nullable: true })
  @IsOptional()
  @Transform(({ value }) => trimNullable(value))
  @ValidateIf((_obj, v) => v !== null)
  @IsString()
  @MaxLength(1000)
  address?: string | null;
}
