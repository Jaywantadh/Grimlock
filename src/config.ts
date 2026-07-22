import os from 'node:os';
import path from 'node:path';
import { z } from 'zod';
import type { WebtrackConfig } from './core/types.js';

const ConfigSchema = z.object({
  startUrl: z.string().url(),
  outFile: z.string().min(1),
  profileDir: z.string().min(1),
  useChrome: z.boolean(),
  headless: z.boolean(),
  screenshots: z.boolean(),
  workerPoolSize: z.number().int().min(1).max(32),
  flushIntervalMs: z.number().int().min(50),
  flushBatchSize: z.number().int().min(1),
  maxQueueSize: z.number().int().min(100),
  logRotateBytes: z.number().int().min(1024),
});

export interface CliOptions {
  url?: string;
  out?: string;
  profile?: string;
  useChrome?: boolean;
  headless?: boolean;
  screenshots?: boolean;
  workers?: string;
}

// Cross-platform application-data directory (Windows: %APPDATA%, macOS/Linux: ~/.webtrack)
function defaultDataDir(): string {
  if (process.platform === 'win32' && process.env['APPDATA']) {
    return path.join(process.env['APPDATA'], 'webtrack');
  }
  return path.join(os.homedir(), '.webtrack');
}

// Cross-platform default system Google Chrome user data directory
function defaultSystemChromeProfileDir(): string {
  if (process.platform === 'win32' && process.env['LOCALAPPDATA']) {
    return path.join(process.env['LOCALAPPDATA'], 'Google', 'Chrome', 'User Data');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome');
  }
  return path.join(os.homedir(), '.config', 'google-chrome');
}

export function formatLogFilename(d = new Date()): string {
  const pad = (n: number, size = 2) => String(n).padStart(size, '0');
  const day = pad(d.getDate());
  const month = pad(d.getMonth() + 1);
  const year = d.getFullYear();

  const hours = pad(d.getHours());
  const mins = pad(d.getMinutes());
  const secs = pad(d.getSeconds());
  const ms = pad(d.getMilliseconds(), 3);

  return `LOGFILE_date-${day}-${month}-${year}_TIME-${hours}-${mins}-${secs}-${ms}.jsonl`;
}

export function resolveConfig(opts: CliOptions): WebtrackConfig {
  const dataDir = defaultDataDir();
  const useChrome = opts.useChrome !== false;

  const raw = {
    startUrl: opts.url ?? 'https://www.google.com',
    outFile: opts.out
      ? path.resolve(process.cwd(), opts.out)
      : path.join(process.cwd(), 'Logs', formatLogFilename()),
    profileDir: opts.profile
      ? path.resolve(process.cwd(), opts.profile)
      : (useChrome ? defaultSystemChromeProfileDir() : path.join(dataDir, 'profile')),
    useChrome,
    headless: !!opts.headless,
    screenshots: !!opts.screenshots,
    workerPoolSize: opts.workers
      ? parseInt(opts.workers, 10)
      : Math.max(1, os.cpus().length - 1),
    flushIntervalMs: 500,
    flushBatchSize: 100,
    maxQueueSize: 5000,
    logRotateBytes: 10 * 1024 * 1024, // 10MB
  };

  const result = ConfigSchema.safeParse(raw);
  if (!result.success) {
    throw new Error(`Invalid configuration: ${result.error.message}`);
  }
  return result.data;
}
