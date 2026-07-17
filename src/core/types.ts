export type ActivityEvent =
  | { type: 'session'; message: string }
  | { type: 'navigation'; url: string; pageId: string }
  | {
      type: 'redirect';
      from: string;
      to: string;
      status: number;
      pageId: string;
    }
  | {
      type: 'click';
      tag: string;
      id: string | null;
      classes: string | null;
      text: string;
      href: string | null;
      x: number;
      y: number;
      pageUrl: string;
      pageId: string;
    }
  | { type: 'tab-open'; url: string; pageId: string }
  | { type: 'tab-close'; url: string; pageId: string }
  | {
      type: 'screenshot';
      pageId: string;
      url: string;
      originalBytes: number;
      compressedBytes: number;
      path: string;
      compressMs: number;
    };

export type StampedEvent = ActivityEvent & { ts: string };

export interface WebtrackConfig {
  startUrl: string;
  outFile: string;
  profileDir: string;
  useChrome: boolean;
  headless: boolean;
  screenshots: boolean;
  workerPoolSize: number;
  flushIntervalMs: number;
  flushBatchSize: number;
  maxQueueSize: number;
  logRotateBytes: number;
}
