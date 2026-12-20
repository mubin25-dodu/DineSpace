import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  Logger,
  NestInterceptor,
} from '@nestjs/common';
import type { Response } from 'express';
import { Observable, finalize, tap } from 'rxjs';
import { isProductionEnv } from '../utils/error-sanitizer.util';

interface HttpRequestMetadata {
  method: string;
  baseUrl: string;
  route?: {
    path?: string | string[];
  };
}

@Injectable()
export class HttpLoggingInterceptor implements NestInterceptor {
  private readonly logger = new Logger(HttpLoggingInterceptor.name);

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    const http = context.switchToHttp();
    const request = http.getRequest<HttpRequestMetadata>();
    const response = http.getResponse<Response>();
    const route = request.route?.path;
    const routePath = Array.isArray(route) ? route.join('|') : route;
    const path = routePath
      ? `${request.baseUrl}${routePath}`
      : '<unmatched route>';
    const startedAt = Date.now();
    let statusCode = response.statusCode;
    let failureMessage: string | null = null;

    return next.handle().pipe(
      tap({
        next: (body: unknown) => {
          if (
            typeof body === 'object' &&
            body !== null &&
            'Success' in body &&
            (body as { Success?: unknown }).Success === false
          ) {
            const rawMessage = (body as { Message?: unknown }).Message;
            failureMessage =
              typeof rawMessage === 'string' && rawMessage.trim()
                ? rawMessage.trim().slice(0, 500)
                : 'Unknown failure';
          }
        },
        error: (exception: unknown) => {
          statusCode =
            exception instanceof HttpException ? exception.getStatus() : 500;
        },
      }),
      finalize(() => {
        const suffix = failureMessage ? ` | Success=false: ${failureMessage}` : '';
        const message = `${request.method} ${path} ${statusCode} ${Date.now() - startedAt}ms${suffix}`;

        if (isProductionEnv()) {
          if (statusCode >= 500) {
            this.logger.error(message);
          } else if (statusCode >= 400 || failureMessage) {
            this.logger.warn(message);
          } else {
            this.logger.log(message);
          }
          return;
        }

        if (statusCode >= 500) {
          console.error(message);
        } else if (statusCode >= 400 || failureMessage) {
          console.warn(message);
        } else {
          console.log(message);
        }
      }),
    );
  }
}
