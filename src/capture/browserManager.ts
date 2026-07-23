import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext } from 'playwright';
import type { WebtrackConfig } from '../core/types.js';

export async function launchBrowser(config: WebtrackConfig): Promise<BrowserContext> {
  const launchOptions: Parameters<typeof chromium.launchPersistentContext>[1] = {
    headless: config.headless,
    viewport: null,
  };

  if (config.useChrome) {
    launchOptions.channel = 'chrome';
  }

  try {
    return await chromium.launchPersistentContext(config.profileDir, launchOptions);
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);

    // If main Chrome profile is locked because Chrome is already open
    if (errMsg.includes('SingletonLock') || errMsg.includes('already in use') || errMsg.includes('EBUSY')) {
      const fallbackDir = path.join(config.profileDir, '..', 'webtrack-profile');
      fs.mkdirSync(fallbackDir, { recursive: true });
      console.log('');
      console.log('\x1b[33m%s\x1b[0m', `[NOTICE] Main Chrome profile ("${config.profileDir}") is currently in use by an open Chrome window.`);
      console.log('\x1b[33m%s\x1b[0m', `         Using profile copy at "${fallbackDir}". (Tip: Close open Chrome windows to connect directly to your primary Chrome session).`);
      console.log('');
      return await chromium.launchPersistentContext(fallbackDir, launchOptions);
    }

    // If system Google Chrome is not installed on their computer, fallback to Playwright's Chromium
    if (errMsg.includes("Executable doesn't exist") || errMsg.includes('channel') || errMsg.includes('Failed to launch')) {
      delete launchOptions.channel;
      return await chromium.launchPersistentContext(config.profileDir, launchOptions);
    }

    throw err;
  }
}
