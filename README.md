# webtrack-pro

Production-grade rebuild of `webtrack-cli` with a decoupled capture/
processing pipeline and a real worker-thread pool for the one genuinely
CPU-bound piece (screenshot compression). See the "Why not thread
everything?" section below before assuming more threads = more speed.

## Architecture

```
src/
  cli.ts                        CLI entry (commander)
  index.ts                      Composition root: wires everything together
  config.ts                     Zod-validated config, cross-platform defaults
  core/
    types.ts                    Shared event/config types
    eventBus.ts                 Typed pub/sub decoupling capture from consumers
  capture/
    browserManager.ts           Launches the persistent Chromium context
    instrument.ts                Click / navigation / redirect / screenshot capture
  pipeline/
    eventQueue.ts                Bounded async queue, batches + backpressure
    workerPool.ts                Generic worker_threads pool (self-healing)
    workers/screenshotWorker.ts  CPU-bound task run inside worker threads
  storage/
    jsonlWriter.ts                Batched, size-rotating JSONL writer
    logger.ts                     App diagnostics logger (pino)
    terminalPrinter.ts            Live color-coded terminal output
```

### Data flow

```
Browser event (click/nav/redirect)
   -> EventBus.publish()                (synchronous, cheap, never blocks)
       -> terminalPrinter               (immediate live output)
       -> EventQueue.push()             (buffered)
             -> drains in batches every 500ms -> JsonlWriter.writeBatch()
```

Screenshot capture runs on a separate path: `page.screenshot()` (fast) hands
the raw PNG to the `WorkerPool`, which round-robins it to one of N worker
threads running `sharp` to resize/compress to WebP. The result comes back
as a `screenshot` event through the same bus. This is the only step that
actually benefits from threading in this app, because it's CPU-bound.

## Why not thread everything?

Click/navigation/redirect capture is I/O-bound (waiting on the browser and
disk), and Node's single-threaded event loop already handles concurrent
I/O well — `worker_threads` there would add IPC overhead for zero gain.
The real speed wins for that path are:

1. **Non-blocking publish** — capture never waits on disk; it just emits
   onto the bus and moves on.
2. **Batched writes** — one `write()` per ~100 events instead of per
   event (configurable via `--out` pipeline internals in `config.ts`).
3. **Bounded queue with backpressure** — if disk falls behind (slow disk,
   huge session), oldest buffered events are dropped rather than the
   browser stalling or memory growing unbounded. A warning is logged when
   this happens.

Worker threads are reserved for the one part of this app that's actually
CPU-bound: image compression. If you add more heavy features later
(e.g. full-text indexing of page content, video frame analysis, log
aggregation/analytics), they belong in the worker pool too — the pool
class in `pipeline/workerPool.ts` is generic and reusable for that.

## Setup

```bash
npm install
npx playwright install chromium
npm run build
npm link       # exposes the `webtrack` command globally
```

## Usage

```bash
webtrack start
webtrack start --url https://github.com --out session1.jsonl
webtrack start --screenshots --workers 4   # enable the worker-thread demo path
webtrack start --profile "$HOME/.config/google-chrome"   # track your real Chrome profile (close Chrome first)
```

Config resolution order: CLI flags -> defaults. Defaults resolve a
cross-platform app-data directory (`%APPDATA%\webtrack` on Windows,
`~/.webtrack` elsewhere) for logs and the browser profile if you don't
override them.

## Runs on every computer

- Node + Playwright are cross-platform (Windows/macOS/Linux) as-is.
- For a machine without Node installed, build a standalone binary using
  Node's built-in [Single Executable Application](https://nodejs.org/api/single-executable-applications.html)
  feature (Node 20+) — a `sea-config.json` + the `package:linux` script in
  `package.json` shows the pattern; repeat per-OS with the target Node
  binary for macOS/Windows. This bundles the JS into the Node binary
  itself; Playwright's browser binary still needs a one-time
  `playwright install chromium` on the target machine (browsers aren't
  bundleable into a SEA).

## Testing

`test/smoke.mjs` verifies the two most failure-prone pieces without
needing a real browser:
- the queue+writer pipeline (no event loss under normal load, correct
  oldest-first drop behavior under overflow)
- the worker pool (concurrent compression tasks complete correctly, pool
  survives and load-balances across workers)

```bash
npm run build
node test/smoke.mjs
```

## What's still missing for a "complete" production system

Being direct about the gaps rather than overselling this:
- No automated end-to-end test against a real Playwright browser (the
  smoke test intentionally isolates the pipeline pieces from the browser,
  since spinning up real Chromium in CI is heavier and flakier).
- No log encryption/redaction — if you browse sites with sensitive form
  data, clicked text content is logged in plaintext.
- No CI pipeline (lint/test/build on push) is included, though the
  project structure is set up cleanly for one.
- The SEA packaging script only shows the Linux case; macOS/Windows need
  their own target binaries.
