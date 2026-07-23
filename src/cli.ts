#!/usr/bin/env node
import { Command } from 'commander';
import { startSession } from './index.js';

const program = new Command();

program
  .name('grimlock')
  .description('Grimlock: Production-grade web activity logger (clicks, navigation, redirects, screenshots).')
  .version('2.0.0');

program
  .command('run')
  .alias('start')
  .description('Start a tracked browsing session')
  .option('-u, --url <url>', 'Starting URL', 'https://www.google.com')
  .option('-o, --out <file>', 'Log file path (.jsonl)')
  .option('--profile <dir>', 'Persistent browser profile directory')
  .option('--no-chrome', 'Disable system Chrome and use Playwright Chromium')
  .option('--headless', 'Run browser headless', false)
  .option('--screenshots', 'Capture + compress screenshots on navigation', false)
  .option('--workers <n>', 'Worker pool size for heavy tasks (default: CPU cores - 1)')
  .action(async (opts) => {
    try {
      await startSession(opts);
    } catch (err) {
      console.error('Failed to start Grimlock session:', err instanceof Error ? err.message : err);
      process.exit(1);
    }
  });

// Case-insensitive CLI parsing: normalize subcommands and flags to lowercase
const normalizedArgv = process.argv.map((arg, idx) => {
  if (idx < 2) return arg;
  // If argument is a flag like --help or -h, or command like run/start
  return arg.toLowerCase();
});

program.parse(normalizedArgv);
