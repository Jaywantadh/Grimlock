import pino from 'pino';

/**
 * This is the app's OWN diagnostic logger (startup, errors, worker
 * crashes) — distinct from the user-activity JSONL log written by
 * JsonlWriter. Keeping them separate means a malformed activity event
 * can never corrupt operational logs, and vice versa.
 */
export function createLogger() {
  return pino({
    level: process.env['WEBTRACK_LOG_LEVEL'] ?? 'info',
    transport: {
      target: 'pino-pretty',
      options: { colorize: true, translateTime: 'HH:MM:ss' },
    },
  });
}
