import { mkdtemp, readFile, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { appendBackendErrorLog } from './file-error-logger';

describe('file-error-logger', () => {
  const originalEnv = process.env.NODE_ENV;
  const originalLogFile = process.env.ERROR_LOG_FILE;
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), 'dinespace-log-test-'));
  });

  afterEach(async () => {
    process.env.NODE_ENV = originalEnv;
    if (originalLogFile === undefined) {
      delete process.env.ERROR_LOG_FILE;
    } else {
      process.env.ERROR_LOG_FILE = originalLogFile;
    }
    await rm(tempDir, { recursive: true, force: true });
  });

  it('does not write error log files outside production', async () => {
    const logPath = join(tempDir, 'error.log');
    process.env.NODE_ENV = 'development';
    process.env.ERROR_LOG_FILE = logPath;

    await appendBackendErrorLog({
      context: 'TestContext',
      message: 'Dev error should stay in console only',
    });

    await expect(readFile(logPath, 'utf8')).rejects.toThrow();
  });

  it('writes sanitized JSON-line error logs in production', async () => {
    const logPath = join(tempDir, 'nested', 'error.log');
    process.env.NODE_ENV = 'production';
    process.env.ERROR_LOG_FILE = logPath;

    await appendBackendErrorLog({
      context: 'AllExceptionFilter',
      message: 'Failed with Bearer secret-token-123',
      stack: 'Error: boom\n  at handler.ts:10',
    });

    const content = await readFile(logPath, 'utf8');
    const parsed = JSON.parse(content.trim()) as Record<string, string>;
    expect(parsed.level).toBe('error');
    expect(parsed.context).toBe('AllExceptionFilter');
    expect(parsed.message).toBe('Failed with Bearer [REDACTED]');
    expect(parsed.stack).toContain('Error: boom');
  });
});
