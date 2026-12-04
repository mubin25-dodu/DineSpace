import { CallHandler, ExecutionContext } from '@nestjs/common';
import { lastValueFrom, Observable, of } from 'rxjs';
import { ApiResponseInterceptor } from './api-response.interceptor';

describe('ApiResponseInterceptor', () => {
  let interceptor: ApiResponseInterceptor;

  beforeEach(() => {
    interceptor = new ApiResponseInterceptor();
  });

  it('wraps raw HTTP responses in the API response shape', async () => {
    const payload = { id: 'public-id' };

    await expect(
      lastValueFrom(
        interceptor.intercept(
          createContext('http'),
          createHandler(of(payload)),
        ),
      ),
    ).resolves.toEqual({ Success: true, Data: payload });
  });

  it('passes existing Result responses through unchanged', async () => {
    const result = {
      Success: false,
      Message: 'Invalid token',
    };

    await expect(
      lastValueFrom(
        interceptor.intercept(createContext('http'), createHandler(of(result))),
      ),
    ).resolves.toBe(result);
  });

  it('does not wrap non-HTTP responses', async () => {
    const payload = { success: true };

    await expect(
      lastValueFrom(
        interceptor.intercept(createContext('ws'), createHandler(of(payload))),
      ),
    ).resolves.toBe(payload);
  });
});

function createHandler<T>(stream: Observable<T>): CallHandler {
  return { handle: () => stream };
}

function createContext(type: 'http' | 'ws'): ExecutionContext {
  return {
    getType: () => type,
  } as unknown as ExecutionContext;
}
