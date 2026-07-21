import { parentPort } from 'node:worker_threads';
import sharp from 'sharp';

interface ScreenshotTask {
  pngBuffer: number[]; // transferred as plain array over postMessage
  quality: number;
}

if (!parentPort) {
  throw new Error('screenshotWorker must be run as a worker thread');
}

parentPort.on('message', async (msg: { id: number; task: ScreenshotTask }) => {
  try {
    const input = Buffer.from(msg.task.pngBuffer);
    const started = Date.now();
    const compressed = await sharp(input)
      .resize({ width: 1280, withoutEnlargement: true })
      .webp({ quality: msg.task.quality })
      .toBuffer();

    parentPort?.postMessage({
      id: msg.id,
      result: {
        buffer: Array.from(compressed),
        originalBytes: input.byteLength,
        compressedBytes: compressed.byteLength,
        compressMs: Date.now() - started,
      },
    });
  } catch (err) {
    parentPort?.postMessage({
      id: msg.id,
      error: err instanceof Error ? err.message : String(err),
    });
  }
});
