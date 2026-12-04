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

    return next.handle().pipe(
      tap({
        error: (exception: unknown) => {
          statusCode =
            exception instanceof HttpException ? exception.getStatus() : 500;
        },
      }),
      finalize(() => {
        const message = `${request.method} ${path} ${statusCode} ${Date.now() - startedAt}ms`;

        if (process.env.NODE_ENV === 'production') {
          if (statusCode >= 500) {
            this.logger.error(message);
          } else if (statusCode >= 400) {
            this.logger.warn(message);
          } else {
            this.logger.log(message);
          }
          return;
        }

        console.log(message);
      }),
    );
  }
}
