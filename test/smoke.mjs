import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import pino from 'pino';
import { EventQueue } from '../dist/pipeline/eventQueue.js';
import { WorkerPool } from '../dist/pipeline/workerPool.js';
import { JsonlWriter } from '../dist/storage/jsonlWriter.js';

const log = pino({ level: 'silent' });

async function testNormalLoad() {
  const outFile = path.resolve(process.cwd(), 'smoke-test-normal.jsonl');
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  const writer = new JsonlWriter(outFile, 1024 * 1024);
  const queue = new EventQueue((batch) => writer.writeBatch(batch), 5000, 10, 100, log);

  for (let i = 0; i < 250; i++) {
    queue.push({ ts: new Date().toISOString(), type: 'session', message: `event-${i}` });
  }
  await queue.close();
  await writer.close();

  const lines = fs.readFileSync(outFile, 'utf-8').trim().split('\n');
  console.log(`[normal load] wrote ${lines.length}/250 lines: ${lines.length === 250 ? 'PASS' : 'FAIL'}`);
}

async function testOverflowDropsOldestNotNewest() {
  const outFile = path.resolve(process.cwd(), 'smoke-test-overflow.jsonl');
  if (fs.existsSync(outFile)) fs.unlinkSync(outFile);
  const writer = new JsonlWriter(outFile, 1024 * 1024);
  const queue = new EventQueue((batch) => writer.writeBatch(batch), 100, 10, 100, log);

  for (let i = 0; i < 250; i++) {
    queue.push({ ts: new Date().toISOString(), type: 'session', message: `event-${i}` });
  }
  await queue.close();
  await writer.close();

  const lines = fs.readFileSync(outFile, 'utf-8').trim().split('\n');
  const last = JSON.parse(lines[lines.length - 1]);
  const keptNewest = last.message === 'event-249';
  console.log(
    `[overflow] kept ${lines.length}/100 max, newest event preserved (${last.message}): ${lines.length === 100 && keptNewest ? 'PASS' : 'FAIL'}`
  );
}

async function testWorkerPool() {
  const testImage = await sharp({
    create: { width: 800, height: 600, channels: 3, background: { r: 100, g: 150, b: 200 } },
  })
    .png()
    .toBuffer();

  const pool = new WorkerPool(
    new URL('../dist/pipeline/workers/screenshotWorker.js', import.meta.url),
    2,
    log
  );

  const results = await Promise.all(
    Array.from({ length: 4 }, () => pool.run({ pngBuffer: Array.from(testImage), quality: 70 }))
  );

  await pool.close();

  const allCompressed = results.every((r) => r.compressedBytes > 0 && r.compressedBytes < r.originalBytes);
  console.log(`[worker pool] compressed ${results.length} images concurrently: ${allCompressed ? 'PASS' : 'FAIL'}`);
  console.log(`  sample: ${results[0].originalBytes}B -> ${results[0].compressedBytes}B in ${results[0].compressMs}ms`);
}

await testNormalLoad();
await testOverflowDropsOldestNotNewest();
await testWorkerPool();
