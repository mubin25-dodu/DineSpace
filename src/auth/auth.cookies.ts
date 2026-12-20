import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

export const ACCESS_COOKIE = 'dinespace_access_token';
export const REFRESH_COOKIE = 'dinespace_refresh_token';
export const CSRF_COOKIE = 'dinespace_csrf';
export const CSRF_HEADER = 'x-csrf-token';

export function cookieDomain(): string | undefined {
  const domain = process.env.COOKIE_DOMAIN?.trim();
  return domain ? domain : undefined;
}

export function cookieName(name: string): string {
  if (process.env.NODE_ENV !== 'production' || name === CSRF_COOKIE) return name;
  if (cookieDomain()) return `__Secure-${name}`;
  return name === ACCESS_COOKIE ? `__Host-${name}` : `__Secure-${name}`;
}

export function parseCookies(
  request: Pick<Request, 'headers'>,
): Record<string, string> {
  const header = request.headers.cookie;
  if (!header) return {};
  return Object.fromEntries(
    header.split(';').flatMap((part) => {
      const index = part.indexOf('=');
      if (index < 1) return [];
      const key = part.slice(0, index).trim();
      const value = part.slice(index + 1).trim();
      try {
        return [[key, decodeURIComponent(value)]];
      } catch {
        return [[key, value]];
      }
    }),
  );
}

export function randomCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function hashesMatch(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(actual, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}

export function isUnsafeMethod(method: string): boolean {
  return !['GET', 'HEAD', 'OPTIONS'].includes(method.toUpperCase());
}

export function getCookie(
  request: Pick<Request, 'headers'>,
  name: string,
): string | undefined {
  const cookies = parseCookies(request);
  return (
    cookies[cookieName(name)] ??
    cookies[`__Secure-${name}`] ??
    cookies[`__Host-${name}`] ??
    cookies[name]
  );
}
