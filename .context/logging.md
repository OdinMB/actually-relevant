# Logging

The server uses [Pino](https://getpino.io/) for structured logging. All application code uses the logger — `console.log/warn/error` are reserved for CLI scripts only.

## Usage

```ts
import { createLogger } from '../lib/logger.js'

const log = createLogger('myModule')

// Info with structured data
log.info({ storyCount: 12, threshold: 3 }, 'starting assessment')

// Error with automatic stack trace serialization
log.error({ err, storyId: 'abc' }, 'assessment failed')

// Warning
log.warn({ url }, 'no content extracted')

// Debug (only shown when LOG_LEVEL=debug)
log.debug({ storyId, rating }, 'pre-assessment result')
```

### Key rules

1. **First argument** is always the structured data object (`{ key: value }`)
2. **Second argument** is the message string (human-readable, lowercase)
3. **Errors** go in `{ err }` — Pino serializes stack traces automatically, no need for `err.message`
4. **Module prefix** is set once via `createLogger('name')` — don't repeat it in messages
5. **Numeric/ID values** go in the data object, not interpolated into the message
6. **Axios errors**: For error sites in HTTP-heavy code (crawl, RSS), prefer `{ reason: summarizeError(err) }` over `{ err }` to avoid serializing bulky response bodies. Import `summarizeError` from `server/src/utils/errors.ts`

## Personal data

Logs never carry an email address, IP address or other identifier of a person in readable form. They go to stdout (Render's log aggregator) and to rotating files kept for `LOG_RETENTION_DAYS`, outside every retention rule and deletion request the database follows.

- **Log a row id, not the person.** Subscription code logs `subscriptionId` (the `pending_subscriptions` row) and `plunkContactId`; whoever needs the address looks it up by id in the database, where deletion applies.
- **Log a flag when only presence matters**: `hasEmail: !!email` (feedback).
- **No home-made hash of an address in logs.** An unkeyed hash of an email or IP is reversible by guessing (the reason for the keyed IP hash, ADR-0037); if correlation ever needs one, use an HMAC under a secret, as `lib/feedbackIpHash.ts` does.
- **Log the fields you need from a third-party response**, never the whole body when it may echo the address (Plunk's verify result logs `valid`, `domainExists`, `isDisposable` only).
- Secrets in links (a confirmation token) are not logged either.

`plunk.test.ts` and `subscribe.test.ts` assert that no logged call contains the address. CLI scripts in `server/src/scripts/` print to the operator's terminal and are outside this rule, but keep addresses out of output that gets pasted elsewhere.

## Configuration

| Environment Variable | Default | Description |
|---|---|---|
| `LOG_LEVEL` | `info` (prod) / `debug` (dev) | Minimum log level |
| `LOG_DIR` | `logs/` | Directory for rotating log files |
| `LOG_RETENTION_DAYS` | `14` | Daily log files to keep |

## Output

### Development (pino-pretty)

```
14:32:05.123 INFO  (myModule): starting assessment
    storyCount: 12
    threshold: 3
```

### Production (JSON)

```json
{"level":30,"time":"2025-06-15T14:32:05.123Z","module":"myModule","storyCount":12,"threshold":3,"msg":"starting assessment"}
```

## Transports

Two transports run in parallel via Pino's worker threads:

1. **Stdout** — `pino-pretty` in dev, raw JSON in production (captured by Render's log aggregator)
2. **Rotating file** — JSON logs written to `LOG_DIR/server.log`, rotated daily, kept for `LOG_RETENTION_DAYS` days

## Log Levels

| Level | When to use |
|---|---|
| `fatal` | Process is about to crash |
| `error` | Operation failed, needs attention |
| `warn` | Unexpected but recoverable (missing content, unknown IDs) |
| `info` | Normal operations (job started/completed, request served) |
| `debug` | Detailed diagnostic info (per-story results, batch details) |
| `trace` | Extremely verbose (rarely used) |

## Fatal errors

An unhandled promise rejection or an uncaught exception still ends the process with exit code 1, so Render restarts the instance, as Node does on its own. What the handlers add (`server/src/lib/processErrors.ts`, installed by `server/src/index.ts` before the server listens) is the record:

1. **A `fatal` log line** through pino (`module: "process"`, `kind: "unhandledRejection" | "uncaughtException"`, the error in `err` with its stack), written first, before anything that could hang.
2. **An admin notice**, best effort: `jobs` / `critical`, title "Server process crashed", dedupe key `process-crash` (so repeated crashes are one row whose count rises). It names the kind and the error's type and code, never its message, since an arbitrary error's text can quote personal data. The database may be the cause, so the handler waits at most 3 seconds (`FATAL_NOTICE_WAIT_MS`) for it; the webhook forward (`WEBHOOK_URL`) runs inside that wait.
3. **A flush** of the log transports (at most 1 second), then `process.exit(1)`.

A second fatal error while the first is handled is logged and exits at once. An error thrown while the modules load, before the handlers are installed, still crashes with Node's raw stderr trace.

## Memory

Render's starter instance is stopped at about 512 MiB of RSS, which counts native memory (canvas renders, the Prisma engine, the pino worker thread) as well as the V8 heap that `--max-old-space-size` caps. That cap (the `start` script) is 320 MB, lowered from 384 on 2026-11-05 after a memory-limit alert under light traffic: with 384 the heap alone could take three quarters of the instance and V8 collects lazily up to its cap, leaving too little for the native side. Since 2026-11-22 it also passes `--max-semi-space-size=4`: a crawl's JSDOM parses make large amounts of short-lived heap garbage, and a small young generation collects it before it piles up (`.context/content-extraction.md`, "CPU & Memory Budget"). So the process logs its memory (`server/src/lib/memoryMonitor.ts`, `module: "memory"`): once at startup and every 5 minutes (`config.memory.logIntervalMs`) with `rssMb`, `heapUsedMb`, `heapTotalMb`, `externalMb` and `arrayBuffersMb`, as `info` "memory", or `warn` "memory high" from 400 MiB of RSS (`config.memory.warnRssMb`). Every scheduled job's `started` and `completed` lines carry `rssMb` too, so a jump can be pinned on a job. After a memory alert: a rising `heapUsedMb` points at JavaScript objects (a cache or a big query), a rising RSS with a flat heap at native memory (image renders). `heapUsedMb` includes garbage not yet collected (a reading of 152 MB once stood for 92–107 MB live), so compare its lows across hours rather than single lines. Two kinds of death: Render's "Killed" is the RSS limit; "FATAL ERROR: Reached heap limit" is the 320 MB heap cap, reached when the live heap is high and a crawl parse lands on it (a large page holds about 56 bytes of heap per byte of readable HTML). The 2026-12-16 04:00 heap death was the link-preview page cache holding about 66 MB of whole pages (`.context/seo.md`, "Link previews"); without it the live heap levels off near 110 MB under a crawler's request mix, a crawl and the intake steps, measured locally on the eval copy.

## Error Serialization

A custom `serializeError` function in `logger.ts` strips bulky axios internals from all logged errors. Without this, logging an axios error via `{ err }` serializes the full HTTP response body (potentially megabytes of HTML), socket objects, TLS session cache, and circular config references, which can cause OOM during the crawl job.

For axios errors, the serializer keeps only: `type`, `message`, `stack`, `code`, `status`, and `url`. Everything else (response body, request object, config) is dropped. Non-axios errors pass through the standard Pino serializer unchanged.

## File Locations

- **Logger module**: `server/src/lib/logger.ts`
- **Error summarizer**: `server/src/utils/errors.ts`
- **HTTP middleware**: `server/src/app.ts` (pino-http)
- **Log output**: `logs/` directory (gitignored)

## Adding Logging to a New File

```ts
import { createLogger } from '../lib/logger.js'
const log = createLogger('myNewModule')
```

Use the module name that matches the file's domain (e.g., `scheduler`, `crawler`, `auth`, `stories`).

## Scripts

CLI scripts in `server/src/scripts/` use `console.log` directly since they are standalone tools, not part of the server process.
