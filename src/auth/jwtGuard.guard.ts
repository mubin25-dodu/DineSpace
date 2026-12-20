import { AuthGuard } from '@nestjs/passport';
import {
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
export class jwtGuard extends AuthGuard('jwt') {
  canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<Request>();
    if (isUnsafeMethod(request.method)) {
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
      if (
        expected.length !== actual.length ||
        !timingSafeEqual(expected, actual)
      ) {
        throw new ForbiddenException('Invalid CSRF token');
      }
    }
    return super.canActivate(context);
  }
}
