import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { GlobalExceptionFilter } from './http-exception.filter';

describe('GlobalExceptionFilter', () => {
  const filter = new GlobalExceptionFilter();

  it('formats standard HttpException into the API error envelope', () => {
    const result = filter.buildErrorResponse(
      new ForbiddenException('Insufficient permissions'),
    );

    expect(result).toEqual({
      statusCode: 403,
      code: 'FORBIDDEN',
      message: 'Insufficient permissions',
      details: null,
    });
  });

  it('preserves structured validation details', () => {
    const result = filter.buildErrorResponse(
      new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Validation failed',
        details: [{ field: 'sku', constraints: ['sku must be a string'] }],
      }),
    );

    expect(result).toEqual({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: [{ field: 'sku', constraints: ['sku must be a string'] }],
    });
  });

  it('maps PostgreSQL unique violation (23505) to 409 Conflict', () => {
    const pgError = Object.assign(new Error('duplicate key value'), {
      code: '23505',
      constraint: 'products_sku_lower_uq',
    });

    const result = filter.buildErrorResponse(pgError);

    expect(result).toEqual({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'A record with the same unique value already exists.',
      details: { constraint: 'products_sku_lower_uq' },
    });
  });

  it('maps unknown errors to 500 without leaking internals', () => {
    const result = filter.buildErrorResponse(new Error('secret stack info'));
    expect(result).toEqual({
      statusCode: 500,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred.',
      details: null,
    });
  });

  it('formats ConflictException cleanly', () => {
    const result = filter.buildErrorResponse(
      new ConflictException('Insufficient stock'),
    );
    expect(result).toEqual({
      statusCode: 409,
      code: 'CONFLICT',
      message: 'Insufficient stock',
      details: null,
    });
  });
});
