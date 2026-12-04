import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

interface ResultEnvelope {
  Success: boolean;
  [key: string]: unknown;
}

@Injectable()
export class ApiResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') {
      return next.handle();
    }

    return next
      .handle()
      .pipe(
        map((response: unknown) =>
          this.isResultEnvelope(response)
            ? response
            : { Success: true, Data: response },
        ),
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
