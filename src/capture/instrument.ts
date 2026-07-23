import type { BrowserContext, Page } from 'playwright';
import type { Logger } from 'pino';
import { EventBus } from '../core/eventBus.js';
import type { WebtrackConfig } from '../core/types.js';
import { WorkerPool } from '../pipeline/workerPool.js';

const CLICK_SCRIPT = `
(function () {
  if (window.__webtrackClickInjected) return;
  window.__webtrackClickInjected = true;
  document.addEventListener('click', function (e) {
    const el = e.target;
    if (!el) return;
    const anchor = el.closest ? el.closest('a') : null;
    const text = (el.innerText || el.textContent || '').trim().slice(0, 80);
    const data = {
      tag: el.tagName || 'unknown',
      id: el.id || null,
      classes: (el.className && typeof el.className === 'string') ? el.className : null,
      text: text,
      href: anchor ? anchor.href : null,
      x: e.clientX,
      y: e.clientY,
      pageUrl: window.location.href
    };
    if (typeof window.__webtrackClick === 'function') {
      window.__webtrackClick(data);
    }
  }, true);
})();
`;

let pageCounter = 0;
const pageMap = new WeakMap<Page, string>();

export interface ScreenshotWorkerResult {
  buffer: number[];
  originalBytes: number;
  compressedBytes: number;
  compressMs: number;
}

export async function instrumentContext(
  context: BrowserContext,
  bus: EventBus,
  config: WebtrackConfig,
  screenshotPool: WorkerPool<unknown, ScreenshotWorkerResult> | null,
  log: Logger
): Promise<void> {
  // Expose binding globally across all current and future pages in the context
  await context.exposeFunction('__webtrackClick', (data: Record<string, unknown>) => {
    const pageUrl = String(data['pageUrl'] ?? '');
    let pageId = 'p-active';
    for (const p of context.pages()) {
      if (p.url() === pageUrl && pageMap.has(p)) {
        pageId = pageMap.get(p)!;
        break;
      }
    }

    bus.publish({
      type: 'click',
      tag: String(data['tag'] ?? 'unknown'),
      id: (data['id'] as string) ?? null,
      classes: (data['classes'] as string) ?? null,
      text: String(data['text'] ?? ''),
      href: (data['href'] as string) ?? null,
      x: Number(data['x'] ?? 0),
      y: Number(data['y'] ?? 0),
      pageUrl,
      pageId,
    });
  });

  // Inject init script into all future frame loads
  await context.addInitScript(CLICK_SCRIPT);

  const attach = async (page: Page): Promise<void> => {
    let pageId = pageMap.get(page);
    if (!pageId) {
      pageId = `p${++pageCounter}`;
      pageMap.set(page, pageId);
      bus.publish({ type: 'tab-open', url: page.url(), pageId });
    }

    // Try evaluating click script directly into page DOM if already loaded
    try {
      await page.evaluate(CLICK_SCRIPT);
    } catch {
      // Ignore errors on restricted chrome:// or uninitialized pages
    }

    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) {
        const pId = pageMap.get(page) || pageId;
        bus.publish({ type: 'navigation', url: frame.url(), pageId: pId });
        if (config.screenshots && screenshotPool) {
          void captureAndCompressScreenshot(page, pId, screenshotPool, bus, log);
        }
      }
    });

    page.on('response', (response) => {
      const status = response.status();
      if (status >= 300 && status < 400) {
        const req = response.request();
        const redirectedFrom = req.redirectedFrom();
        const pId = pageMap.get(page) || pageId;
        bus.publish({
          type: 'redirect',
          from: redirectedFrom ? redirectedFrom.url() : req.url(),
          to: response.headers()['location'] ?? '(unknown)',
          status,
          pageId: pId,
        });
      }
    });

    page.on('close', () => {
      const pId = pageMap.get(page) || pageId;
      bus.publish({ type: 'tab-close', url: page.url(), pageId: pId });
    });
  };

  context.on('page', (page) => {
    void attach(page);
  });

  const existing = context.pages();
  for (const page of existing) {
    await attach(page);
  }
}

async function captureAndCompressScreenshot(
  page: Page,
  pageId: string,
  pool: WorkerPool<unknown, ScreenshotWorkerResult>,
  bus: EventBus,
  log: Logger
): Promise<void> {
  try {
    const pngBuffer = await page.screenshot({ type: 'png' });
    const result = await pool.run({
      pngBuffer: Array.from(pngBuffer),
      quality: 70,
    });

    const path = `screenshot-${pageId}-${Date.now()}.webp`;
    bus.publish({
      type: 'screenshot',
      pageId,
      url: page.url(),
      originalBytes: result.originalBytes,
      compressedBytes: result.compressedBytes,
      compressMs: result.compressMs,
      path,
    });
  } catch (err) {
    log.warn({ err, pageId }, 'screenshot capture/compression failed');
  }
}
