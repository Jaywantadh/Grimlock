import type { StampedEvent } from '../core/types.js';
import type { Logger } from 'pino';

/**
 * Producer/consumer queue sitting between event capture and the disk
 * writer. Capture publishes events (cheap, synchronous, never blocks the
 * browser). This queue buffers them and a background loop drains them in
 * batches into the consumer.
 *
 * Backpressure: if the consumer falls behind and the queue hits
 * maxSize, oldest events are dropped (not the newest) and a warning is
 * logged, trading completeness for keeping the live session responsive.
 * This is a deliberate choice: a logging tool should never be the reason
 * the browser itself becomes sluggish.
 */
export class EventQueue {
  private buffer: StampedEvent[] = [];
  private draining = false;
  private closed = false;

  constructor(
    private readonly consume: (batch: StampedEvent[]) => Promise<void>,
    private readonly maxSize: number,
    private readonly batchSize: number,
    private readonly flushIntervalMs: number,
    private readonly log: Logger
  ) {
    this.scheduleDrain();
  }

  push(event: StampedEvent): void {
    if (this.closed) return;
    if (this.buffer.length >= this.maxSize) {
      this.buffer.shift(); // drop oldest
      this.log.warn({ maxSize: this.maxSize }, 'queue overflow, dropping oldest event');
    }
    this.buffer.push(event);
  }

  private scheduleDrain(): void {
    setInterval(() => {
      void this.drain();
    }, this.flushIntervalMs).unref();
  }

  private async drain(): Promise<void> {
    if (this.draining || this.buffer.length === 0) return;
    this.draining = true;
    try {
      while (this.buffer.length > 0) {
        const batch = this.buffer.splice(0, this.batchSize);
        await this.consume(batch);
      }
    } catch (err) {
      this.log.error({ err }, 'failed to drain event queue batch');
    } finally {
      this.draining = false;
    }
  }

  /** Flush everything and stop accepting new events. Call on shutdown. */
  async close(): Promise<void> {
    this.closed = true;
    await this.drain();
  }
}
