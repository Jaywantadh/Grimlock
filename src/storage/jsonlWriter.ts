import fs from 'node:fs';
import path from 'node:path';
import type { StampedEvent } from '../core/types.js';

/**
 * Writes activity events as JSON Lines, batched instead of one write()
 * syscall per event (the biggest single throughput win in this pipeline).
 * Rotates to a new file once the current one exceeds `rotateBytes`, so a
 * long-running session never produces one unbounded file.
 */
export class JsonlWriter {
  private stream: fs.WriteStream;
  private currentBytes = 0;
  private fileIndex = 0;
  private readonly baseFile: string;

  constructor(
    outFile: string,
    private readonly rotateBytes: number
  ) {
    this.baseFile = outFile;
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    this.stream = fs.createWriteStream(this.currentPath(), { flags: 'a' });
  }

  private currentPath(): string {
    if (this.fileIndex === 0) return this.baseFile;
    const ext = path.extname(this.baseFile);
    const base = this.baseFile.slice(0, -ext.length || undefined);
    return `${base}.${this.fileIndex}${ext}`;
  }

  private rotateIfNeeded(nextChunkSize: number): void {
    if (this.currentBytes + nextChunkSize <= this.rotateBytes) return;
    this.stream.end();
    this.fileIndex++;
    this.currentBytes = 0;
    this.stream = fs.createWriteStream(this.currentPath(), { flags: 'a' });
  }

  async writeBatch(events: StampedEvent[]): Promise<void> {
    if (events.length === 0) return;
    const lines = events.map((e) => JSON.stringify(e)).join('\n') + '\n';
    const size = Buffer.byteLength(lines);
    this.rotateIfNeeded(size);
    this.currentBytes += size;

    await new Promise<void>((resolve, reject) => {
      this.stream.write(lines, (err) => (err ? reject(err) : resolve()));
    });
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.stream.end(resolve));
  }
}
