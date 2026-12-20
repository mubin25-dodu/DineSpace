import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import {
  CSRF_COOKIE,
  CSRF_HEADER,
  isUnsafeMethod,
  parseCookies,
} from './auth.cookies';

@Injectable()
export class CsrfGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<Request>();
    if (!isUnsafeMethod(request.method)) {
      return true;
    }

    const cookies = parseCookies(request);
    const cookieToken = cookies[CSRF_COOKIE];
    const headerValue = request.headers[CSRF_HEADER];
    const headerToken =
      typeof headerValue === 'string' ? headerValue.trim() : '';

    if (!cookieToken || !headerToken) {
      throw new ForbiddenException('Invalid CSRF token');
    }

    const expected = Buffer.from(cookieToken, 'utf8');
    const actual = Buffer.from(headerToken, 'utf8');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
      throw new ForbiddenException('Invalid CSRF token');
    }

    return true;
  }
}
