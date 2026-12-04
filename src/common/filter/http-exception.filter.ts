import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Request, Response } from 'express';

@Catch()
export class AllExceptionFilter implements ExceptionFilter {
  private logger = new Logger('ExceptionFilter');
  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    if (exception instanceof HttpException) {
      const responseBody = exception.getResponse();
      if (typeof responseBody === 'string') {
        message = responseBody;
      } else if (
        typeof responseBody === 'object' &&
        responseBody !== null &&
        'message' in responseBody
      ) {
        const exceptionMessage = responseBody.message;
        if (typeof exceptionMessage === 'string') {
          message = exceptionMessage;
        } else if (Array.isArray(exceptionMessage)) {
          message = exceptionMessage.map(String).join(', ');
        } else {
          message = 'Request failed';
        }
      } else {
        message = 'Request failed';
      }
    }
    this.logger.error(
      `${request.method} ${request.url} ${status}`,
      String(exception),
    );
    response.status(status).json({
      Success: false,
      Data: null,
      Message: message,
      statusCode: status,
      timestamp: new Date().toISOString(),
      path: request.url,
    });
  }
}
