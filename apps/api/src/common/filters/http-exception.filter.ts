import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

export interface ApiErrorResponse {
  statusCode: number;
  code: string;
  message: string;
  details: unknown;
}

interface PgErrorLike {
  code?: string;
  detail?: string;
  constraint?: string;
}

const STATUS_CODE_MAP: Record<number, string> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNPROCESSABLE_ENTITY]: 'VALIDATION_ERROR',
  [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

function extractPgError(exception: unknown): PgErrorLike | null {
  if (!exception || typeof exception !== 'object') {
    return null;
  }

  const direct = exception as PgErrorLike & { cause?: PgErrorLike };
  if (typeof direct.code === 'string' && /^\d{5}$/.test(direct.code)) {
    return direct;
  }
  if (
    direct.cause &&
    typeof direct.cause.code === 'string' &&
    /^\d{5}$/.test(direct.cause.code)
  ) {
    return direct.cause;
  }
  return null;
}

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request & { requestId?: string }>();

    const payload = this.buildErrorResponse(exception);

    if (payload.statusCode >= 500) {
      this.logger.error(
        JSON.stringify({
          requestId: request.requestId ?? null,
          method: request.method,
          path: request.originalUrl ?? request.url,
          statusCode: payload.statusCode,
          code: payload.code,
          error:
            exception instanceof Error ? exception.message : String(exception),
        }),
      );
    }

    response.status(payload.statusCode).json(payload);
  }

  buildErrorResponse(exception: unknown): ApiErrorResponse {
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();

      if (typeof rawResponse === 'string') {
        return {
          statusCode,
          code: STATUS_CODE_MAP[statusCode] ?? 'HTTP_ERROR',
          message: rawResponse,
          details: null,
        };
      }

      const body = rawResponse as {
        code?: string;
        message?: string | string[];
        details?: unknown;
      };

      const isMessageArray = Array.isArray(body.message);
      const message = Array.isArray(body.message)
        ? 'Validation failed'
        : (body.message ?? exception.message);

      return {
        statusCode,
        code: body.code ?? STATUS_CODE_MAP[statusCode] ?? 'HTTP_ERROR',
        message,
        details: body.details ?? (isMessageArray ? body.message : null),
      };
    }

    const pgError = extractPgError(exception);
    if (pgError?.code === '23505') {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONFLICT',
        message: 'A record with the same unique value already exists.',
        details: pgError.constraint ? { constraint: pgError.constraint } : null,
      };
    }
    if (pgError?.code === '23503') {
      return {
        statusCode: HttpStatus.BAD_REQUEST,
        code: 'INVALID_REFERENCE',
        message: 'Referenced record does not exist or cannot be removed.',
        details: pgError.constraint ? { constraint: pgError.constraint } : null,
      };
    }
    if (pgError?.code === '23514') {
      return {
        statusCode: HttpStatus.CONFLICT,
        code: 'CONSTRAINT_VIOLATION',
        message: 'Operation violates a database integrity constraint.',
        details: pgError.constraint ? { constraint: pgError.constraint } : null,
      };
    }

    return {
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred.',
      details: null,
    };
  }
}
