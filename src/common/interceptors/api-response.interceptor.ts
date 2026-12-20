import {
  CallHandler,
  ExecutionContext,
  Injectable,
  Logger,
  NestInterceptor,
  StreamableFile,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { map, Observable } from 'rxjs';
import {
  logServerError,
  toUserReadableMessage,
} from '../utils/error-sanitizer.util';

interface ResultEnvelope {
  Success: boolean;
  Data?: unknown;
  Message?: unknown;
  [key: string]: unknown;
}

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  private readonly logger = new Logger(ApiResponseInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const response = http.getResponse<Response>();

    return next.handle().pipe(
      map((payload: unknown) => {
        if (payload instanceof StreamableFile) {
          return payload;
        }

        const statusCode = response.statusCode;
        const timestamp = new Date().toISOString();

        if (this.isResultEnvelope(payload)) {
          if (!payload.Success) {
            const rawMessage = payload.Message;
            const { message, wasSanitized } = toUserReadableMessage(
              rawMessage,
              'Request could not be completed. Please try again.',
            );

            if (wasSanitized) {
              logServerError(
                this.logger,
                `${request.method} ${request.url} ${statusCode} [ServiceFailure]`,
                rawMessage,
              );
            }

            return {
              ...payload,
              Success: false,
              Message: message,
              statusCode,
              timestamp,
            };
          }

          return {
            ...payload,
            Success: true,
            statusCode,
            timestamp,
          };
        }

        return {
          Success: true,
          statusCode,
          Message: 'Success',
          Data: payload ?? null,
          timestamp,
        };
      }),
    );
  }

  private isResultEnvelope(response: unknown): response is ResultEnvelope {
    return (
      typeof response === 'object' &&
      response !== null &&
      'Success' in response &&
      typeof response.Success === 'boolean'
    );
  }
}
