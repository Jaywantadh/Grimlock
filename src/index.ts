import type { CliOptions } from './config.js';
import { resolveConfig } from './config.js';
import { EventBus } from './core/eventBus.js';
import type { StampedEvent } from './core/types.js';
import { EventQueue } from './pipeline/eventQueue.js';
import { WorkerPool } from './pipeline/workerPool.js';
import { JsonlWriter } from './storage/jsonlWriter.js';
import { SummaryWriter } from './storage/summaryWriter.js';
import { createLogger } from './storage/logger.js';
import { printPretty } from './storage/terminalPrinter.js';
import { launchBrowser } from './capture/browserManager.js';
import { instrumentContext, type ScreenshotWorkerResult } from './capture/instrument.js';

export async function startSession(opts: CliOptions): Promise<void> {
  const config = resolveConfig(opts);
  const log = createLogger();

  const bus = new EventBus();
  const writer = new JsonlWriter(config.outFile, config.logRotateBytes);
  const summaryWriter = new SummaryWriter(config.outFile);

  const queue = new EventQueue(
    async (batch) => {
      await writer.writeBatch(batch);
      await summaryWriter.writeBatch(batch);
    },
    config.maxQueueSize,
    config.flushBatchSize,
    config.flushIntervalMs,
    log
  );

  // Live terminal output subscribes directly to the bus (cheap, synchronous);
  // durable disk writes go through the queue (batched, backpressure-aware).
  bus.onActivity((event) => {
    printPretty(event);
    queue.push({ ...event, ts: new Date().toISOString() } as StampedEvent);
  });

  const screenshotPool = config.screenshots
    ? new WorkerPool<unknown, ScreenshotWorkerResult>(
        new URL('./pipeline/workers/screenshotWorker.js', import.meta.url),
        config.workerPoolSize,
        log
      )
    : null;

  bus.publish({
    type: 'session',
    message: `Starting session -> ${config.outFile} (workers: ${config.workerPoolSize}, screenshots: ${config.screenshots})`,
  });

  const context = await launchBrowser(config);
  await instrumentContext(context, bus, config, screenshotPool, log);

  // Navigate initial page to startUrl (default: https://www.google.com)
  const pages = context.pages();
  const initialPage = pages.length > 0 ? pages[0] : await context.newPage();
  if (initialPage && (initialPage.url() === 'about:blank' || !initialPage.url())) {
    void initialPage.goto(config.startUrl).catch(() => {});
  }

  console.log('');
  console.log('Tracking started. Browse normally in the opened window.');
  console.log('Press Ctrl+C here, or close the browser window, to stop.');
  console.log('');

  let shuttingDown = false;
  const shutdown = async (): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    bus.publish({ type: 'session', message: 'Shutting down, flushing logs...' });
    try {
      await context.close();
    } catch {
      // already closed
    }
    await queue.close();
    await writer.close();
    await summaryWriter.close();
    if (screenshotPool) await screenshotPool.close();
    log.info('shutdown complete');
    process.exit(0);
  };

  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
  context.on('close', () => void shutdown());
}
