import fs from 'node:fs';
import path from 'node:path';
import type { StampedEvent } from '../core/types.js';

export function formatEventAsNarrative(event: StampedEvent): string {
  const dateStr = new Date(event.ts).toLocaleTimeString();
  switch (event.type) {
    case 'navigation':
      return `[${dateStr}] NAVIGATED  Opened webpage: ${event.url} (Tab #${event.pageId})`;
    case 'click': {
      let details = '';
      if (event.text && event.href) {
        details = `Clicked link "${event.text}" -> ${event.href}`;
      } else if (event.text) {
        details = `Clicked "${event.text}" (<${event.tag.toLowerCase()}> element)`;
      } else if (event.href) {
        details = `Clicked link -> ${event.href}`;
      } else {
        details = `Clicked <${event.tag.toLowerCase()}> element at position (x: ${event.x}, y: ${event.y})`;
      }
      return `[${dateStr}] CLICKED    ${details} on ${event.pageUrl}`;
    }
    case 'redirect':
      return `[${dateStr}] REDIRECTED (${event.status}) From ${event.from} -> ${event.to}`;
    case 'tab-open':
      return `[${dateStr}] NEW TAB    Opened browser tab #${event.pageId} (${event.url})`;
    case 'tab-close':
      return `[${dateStr}] TAB CLOSED  Closed browser tab #${event.pageId} (${event.url})`;
    case 'screenshot': {
      const saved = Math.round((1 - event.compressedBytes / event.originalBytes) * 100);
      return `[${dateStr}] SNAPSHOT   Captured screenshot: ${(event.originalBytes / 1024).toFixed(0)}KB -> ${(event.compressedBytes / 1024).toFixed(0)}KB (-${saved}%)`;
    }
    case 'session':
      return `[${dateStr}] SESSION    ${event.message}`;
  }
}

export class SummaryWriter {
  private stream: fs.WriteStream;

  constructor(jsonlPath: string) {
    const ext = path.extname(jsonlPath);
    const txtPath = jsonlPath.slice(0, -ext.length || undefined) + '.txt';
    fs.mkdirSync(path.dirname(txtPath), { recursive: true });
    this.stream = fs.createWriteStream(txtPath, { flags: 'a' });
  }

  async writeBatch(events: StampedEvent[]): Promise<void> {
    if (events.length === 0) return;
    const lines = events.map((e) => formatEventAsNarrative(e)).join('\n') + '\n';
    await new Promise<void>((resolve, reject) => {
      this.stream.write(lines, (err) => (err ? reject(err) : resolve()));
    });
  }

  async close(): Promise<void> {
    await new Promise<void>((resolve) => this.stream.end(resolve));
  }
}
