import { ConsoleLogger, Injectable } from '@nestjs/common';
import { appendFile, mkdir } from 'fs/promises';
import { dirname, join } from 'path';
import { isProductionEnv } from '../utils/error-sanitizer.util';

export interface ErrorLogEntry {
  context?: string;
  message: string;
  stack?: string;
}

export function resolveErrorLogFilePath(): string {
  const configured = process.env.ERROR_LOG_FILE?.trim();
  if (configured) return configured;
  return join(process.cwd(), 'logs', 'error.log');
}

function sanitizeText(value: unknown, maxLength: number): string {
  const raw =
    typeof value === 'string'
      ? value
      : value instanceof Error
        ? value.message
        : String(value ?? '');
  return raw
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, 'Bearer [REDACTED]')
    .slice(0, maxLength);
}

export async function appendBackendErrorLog(
  entry: ErrorLogEntry,
): Promise<void> {
  if (!isProductionEnv()) {
    return;
  }

  const filePath = resolveErrorLogFilePath();
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    level: 'error',
    context: entry.context ? sanitizeText(entry.context, 120) : 'Application',
    message: sanitizeText(entry.message, 1500),
    ...(entry.stack ? { stack: sanitizeText(entry.stack, 4000) } : {}),
  });

  try {
    await mkdir(dirname(filePath), { recursive: true });
    await appendFile(filePath, `${payload}\n`, 'utf8');
  } catch {
    // Do not crash request handling on read-only filesystems (e.g. serverless)
  }
}

@Injectable()
export class ProductionFileLogger extends ConsoleLogger {
  override error(message: unknown, ...optionalParams: unknown[]): void {
    super.error(message, ...optionalParams);

    if (!isProductionEnv()) {
      return;
    }

    let stack: string | undefined;
    let context: string | undefined;

    if (optionalParams.length >= 2) {
      stack =
        typeof optionalParams[0] === 'string' ? optionalParams[0] : undefined;
      context =
        typeof optionalParams[optionalParams.length - 1] === 'string'
          ? String(optionalParams[optionalParams.length - 1])
          : undefined;
    } else if (optionalParams.length === 1) {
      const single = optionalParams[0];
      if (typeof single === 'string') {
        if (single.includes('\n') || single.startsWith('Error')) {
          stack = single;
        } else {
          context = single;
        }
      }
    }

    if (message instanceof Error && !stack) {
      stack = message.stack;
    }

    void appendBackendErrorLog({
      context,
      message: message instanceof Error ? message.message : String(message),
      stack,
    });
  }
}
