import { HttpStatus, Logger } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';

export interface PostgresDriverError {
  code?: string;
  detail?: string;
  constraint?: string;
  column?: string;
  table?: string;
}

const TECHNICAL_ERROR_PATTERNS: RegExp[] = [
  /\b(QueryFailedError|EntityNotFoundError|TypeORMError|TypeORM|Sequelize|PrismaClient)\b/i,
  /\b(TypeError|ReferenceError|SyntaxError|RangeError|URIError):/i,
  /\b(ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN)\b/i,
  /\b(SELECT|INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE)\b/i,
  /\bcolumn\s+["\w.]+\s+does\s+not\s+exist\b/i,
  /\brelation\s+["\w.]+\s+does\s+not\s+exist\b/i,
  /\bduplicate\s+key\s+value\s+violates\b/i,
  /\bviolates\s+(foreign\s+key|not-null|unique|check)\s+constraint\b/i,
  /\binvalid\s+input\s+syntax\s+for\s+type\b/i,
  /\bat\s+[^\s]+\s+\([^)]+:\d+:\d+\)/i,
  /(?:[A-Za-z]:\\|\/(?:var|usr|home|etc|srv|opt|app)\/)[^\s]{3,}/,
  /\bBearer\s+[A-Za-z0-9._-]{10,}/i,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
];

export function isProductionEnv(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function isTechnicalErrorMessage(message: string): boolean {
  return TECHNICAL_ERROR_PATTERNS.some((pattern) => pattern.test(message));
}

export function mapQueryFailedError(exception: QueryFailedError): {
  status: number;
  message: string;
} {
  const driverError = (exception.driverError || {}) as PostgresDriverError;

  switch (driverError.code) {
    case '23505':
      return {
        status: HttpStatus.CONFLICT,
        message: 'A record with this value already exists',
      };
    case '23503':
      return {
        status: HttpStatus.CONFLICT,
        message: 'The operation conflicts with a related record',
      };
    case '23502':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'A required field is missing',
      };
    case '23514':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'The submitted value violates a validation constraint',
      };
    case '23P01':
      return {
        status: HttpStatus.CONFLICT,
        message: 'The submitted value conflicts with an existing record',
      };
    case '22P02':
    case '22007':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'A submitted value has an invalid format',
      };
    case '22001':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'A submitted value is too long',
      };
    case '22003':
    case '22012':
      return {
        status: HttpStatus.BAD_REQUEST,
        message: 'A submitted numeric value is out of range',
      };
    case '40001':
    case '40P01':
    case '53300':
    case '57P01':
    case '08000':
    case '08001':
    case '08004':
    case '08006':
      return {
        status: HttpStatus.SERVICE_UNAVAILABLE,
        message: 'Service is temporarily unavailable. Please try again shortly',
      };
    default:
      if (driverError.code?.startsWith('42')) {
        return {
          status: HttpStatus.INTERNAL_SERVER_ERROR,
          message: 'Database operation could not be completed',
        };
      }
      if (driverError.code?.startsWith('08')) {
        return {
          status: HttpStatus.SERVICE_UNAVAILABLE,
          message: 'Service is temporarily unavailable. Please try again shortly',
        };
      }
      return {
        status: HttpStatus.INTERNAL_SERVER_ERROR,
        message: 'Database operation failed. Please try again',
      };
  }
}

export function toUserReadableMessage(
  rawMessage: unknown,
  fallback = 'Something went wrong. Please try again.',
): { message: string; wasSanitized: boolean } {
  if (typeof rawMessage !== 'string') {
    return { message: fallback, wasSanitized: rawMessage !== undefined && rawMessage !== null };
  }

  const cleaned = rawMessage.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { message: fallback, wasSanitized: false };
  }

  if (isTechnicalErrorMessage(cleaned)) {
    if (/duplicate\s+key\s+value/i.test(cleaned)) {
      return {
        message: 'A record with this value already exists',
        wasSanitized: true,
      };
    }
    if (/violates\s+foreign\s+key/i.test(cleaned)) {
      return {
        message: 'The operation conflicts with a related record',
        wasSanitized: true,
      };
    }
    if (/violates\s+not-null/i.test(cleaned)) {
      return {
        message: 'A required field is missing',
        wasSanitized: true,
      };
    }
    if (/invalid\s+input\s+syntax/i.test(cleaned)) {
      return {
        message: 'A submitted value has an invalid format',
        wasSanitized: true,
      };
    }
    if (/ECONNREFUSED|ECONNRESET|ETIMEDOUT/i.test(cleaned)) {
      return {
        message: 'Service is temporarily unavailable. Please try again shortly',
        wasSanitized: true,
      };
    }
    return { message: fallback, wasSanitized: true };
  }

  return { message: cleaned, wasSanitized: false };
}

export function logServerError(
  logger: Logger,
  summary: string,
  detail?: unknown,
): void {
  if (isProductionEnv()) {
    const trace =
      detail instanceof Error
        ? detail.stack
        : detail !== undefined
          ? String(detail)
          : undefined;
    logger.error(summary, trace);
    return;
  }

  if (detail !== undefined) {
    console.error(`[ERROR] ${summary}\n`, detail);
  } else {
    console.error(`[ERROR] ${summary}`);
  }
}
