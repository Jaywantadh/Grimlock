import { Worker } from 'node:worker_threads';
import type { Logger } from 'pino';

interface PendingTask<TResult> {
  resolve: (value: TResult) => void;
  reject: (err: Error) => void;
}

/**
 * A minimal, dependency-free worker-thread pool.
 *
 * Use this only for genuinely CPU-bound work (image compression, hashing,
 * heavy parsing/aggregation). It is deliberately NOT used for the click/
 * navigation capture path, because that work is I/O-bound and threading
 * would add overhead without any speedup. Screenshot compression (see
 * workers/screenshotWorker.ts) is the demonstrated heavy task here.
 */
export class WorkerPool<TTask, TResult> {
  private workers: Worker[] = [];
  private nextWorker = 0;
  private pending = new Map<number, PendingTask<TResult>>();
  private taskIdCounter = 0;

  constructor(
    private readonly workerScriptUrl: URL,
    private readonly size: number,
    private readonly log: Logger
  ) {
    for (let i = 0; i < size; i++) {
      this.spawnWorker(i);
    }
  }

  private spawnWorker(index: number): void {
    const worker = new Worker(this.workerScriptUrl);

    worker.on('message', (msg: { id: number; result?: TResult; error?: string }) => {
      const task = this.pending.get(msg.id);
      if (!task) return;
      this.pending.delete(msg.id);
      if (msg.error) {
        task.reject(new Error(msg.error));
      } else {
        task.resolve(msg.result as TResult);
      }
    });

    worker.on('error', (err) => {
      this.log.error({ err, workerIndex: index }, 'worker crashed, respawning');
      this.spawnWorker(index); // self-healing: replace a crashed worker
    });

    this.workers[index] = worker;
  }

  run(task: TTask): Promise<TResult> {
    return new Promise((resolve, reject) => {
      const id = this.taskIdCounter++;
      this.pending.set(id, { resolve, reject });

      const worker = this.workers[this.nextWorker % this.size];
      this.nextWorker++;
      worker?.postMessage({ id, task });
    });
  }

  async close(): Promise<void> {
    await Promise.all(this.workers.map((w) => w.terminate()));
  }
}
