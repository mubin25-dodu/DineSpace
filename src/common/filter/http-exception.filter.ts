import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import {
  EntityNotFoundError,
  QueryFailedError,
  TypeORMError,
} from 'typeorm';
import {
  logServerError,
  mapQueryFailedError,
  toUserReadableMessage,
} from '../utils/error-sanitizer.util';

@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const method = request.method || 'UNKNOWN';
    const url = request.url || '/';

    const { status, message } = this.mapException(exception);

    logServerError(this.logger, `${method} ${url} ${status}`, exception);

    response.status(status).json({
      Success: false,
      Data: null,
      Message: message,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: url,
    });
  }

  private mapException(exception: unknown): {
    status: number;
    message: string;
  } {
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const rawMessage = this.getHttpExceptionMessage(exception);
      const fallback =
        status >= 500
          ? 'Internal server error'
          : status === HttpStatus.UNAUTHORIZED
            ? 'Authentication required'
            : status === HttpStatus.FORBIDDEN
              ? 'You do not have permission to perform this action'
              : status === HttpStatus.NOT_FOUND
                ? 'Requested resource was not found'
                : 'Request failed';
      const { message } = toUserReadableMessage(rawMessage, fallback);
      return { status, message };
    }

    if (exception instanceof EntityNotFoundError) {
      return {
        status: HttpStatus.NOT_FOUND,
        message: 'Requested record was not found',
      };
    }

    if (exception instanceof QueryFailedError) {
      return mapQueryFailedError(exception);
    }

    if (exception instanceof TypeORMError) {
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Database operation could not be completed',
      };
    }

    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      message: 'Internal server error',
    };
  }

  private getHttpExceptionMessage(exception: HttpException): string {
    const responseBody = exception.getResponse();

    if (typeof responseBody === 'string') {
      return responseBody;
    }

    if (typeof responseBody === 'object' && responseBody !== null) {
      const responseMessage = (responseBody as { message?: unknown }).message;
      if (Array.isArray(responseMessage)) {
        return responseMessage.map(String).join(', ');
      }
      if (typeof responseMessage === 'string') {
        return responseMessage;
      }
    }

    return exception.message || 'Request failed';
  }
}
