import prisma from './lib/prisma.js'
import { createLogger } from './lib/logger.js'
import { startScheduler, stopScheduler, waitForRunningJobs } from './jobs/scheduler.js'
import { releaseHeldJobLeases } from './jobs/jobLease.js'
import { recordShutdownInterruptions } from './jobs/interruptedRuns.js'
import { config } from './config.js'
import { cleanupExpiredTokens } from './services/auth.js'
import { taskRegistry } from './lib/taskRegistry.js'
import { releaseHeldLeases } from './services/podcastPipeline.js'
import { checkPodcastConfigAtBoot } from './jobs/podcastBootCheck.js'
import { backfillSourceSummariesAtBoot } from './jobs/sourceSummaryBoot.js'
import { installProcessErrorHandlers } from './lib/processErrors.js'
import { startHomepageRefresh, stopHomepageRefresh } from './services/homepage.js'
import { logMemory, startMemoryMonitor, stopMemoryMonitor } from './lib/memoryMonitor.js'
import { startApiUsageWrites, stopApiUsageWrites } from './services/apiUsage.js'
import app from './app.js'

// Before the server listens and the scheduler starts, so every later crash goes through pino
// (.context/logging.md, "Fatal errors")
installProcessErrorHandlers()

const log = createLogger('server')
const PORT = config.port

const DRAIN_POLL_MS = 500
const FORCE_EXIT_MS = 10_000

let shuttingDown = false

const CLEANUP_INTERVAL_MS = 60 * 60 * 1000 // 1 hour

/**
 * Warm the homepage data, start the scheduler and, where this process schedules jobs, the boot
 * podcast configuration check and the source summary backfill.
 */
export function startBackgroundWork(): void {
  // Every process that serves visitors keeps its own warm copy (services/homepage.ts)
  startHomepageRefresh()
  // A memory line now and every few minutes, so a host memory alert comes with numbers
  logMemory()
  startMemoryMonitor()
  startApiUsageWrites()
  // Retries with backoff while the database is unavailable; alerts once. Schedules nothing with
  // SCHEDULER_ENABLED=false (scheduler.ts)
  startScheduler()
  // Alerts at once when a podcast job is enabled but a setting is missing (never throws). The alert
  // concerns scheduled podcast runs, so a process that schedules nothing skips it
  if (config.scheduler.enabled) void checkPodcastConfigAtBoot()
  // Fills the source summary of stories researched before the column existed, in small batches with
  // no model call (idempotent, never throws). One process is enough, so the one that schedules jobs
  if (config.scheduler.enabled) void backfillSourceSummariesAtBoot()
}

const server = app.listen(PORT, () => {
  log.info({ port: PORT }, 'server started')
  startBackgroundWork()
})

const tokenCleanupTimer = setInterval(async () => {
  if (shuttingDown) return
  try {
    const count = await cleanupExpiredTokens()
    if (count > 0) log.info({ count }, 'cleaned up expired refresh tokens')
  } catch (err) {
    log.error({ err }, 'failed to clean up expired tokens')
  }
}, CLEANUP_INTERVAL_MS)

export async function shutdown(): Promise<void> {
  if (shuttingDown) return
  shuttingDown = true

  log.info('graceful shutdown initiated')

  // Force-exit safety net
  const forceTimer = setTimeout(() => {
    log.error({ running: taskRegistry.getProcessingStoryIds().length }, 'forced exit after timeout')
    process.exit(1)
  }, FORCE_EXIT_MS)
  forceTimer.unref()

  // 1. Stop scheduler and cleanup timers
  stopScheduler()
  stopHomepageRefresh()
  stopMemoryMonitor()
  clearInterval(tokenCleanupTimer)

  // 2. Close HTTP server (stop accepting new connections)
  await new Promise<void>(resolve => {
    server.close(() => resolve())
  })
  // The last minute's API usage (one transaction, never throws)
  await stopApiUsageWrites()

  // 3. Wait for running tasks to drain (with deadline so cleanup always runs)
  const drainDeadline = Date.now() + FORCE_EXIT_MS - 1000
  while (taskRegistry.getProcessingStoryIds().length > 0) {
    if (Date.now() > drainDeadline) {
      log.warn({ running: taskRegistry.getProcessingStoryIds().length }, 'drain timeout exceeded, proceeding with shutdown')
      break
    }
    log.info({ running: taskRegistry.getProcessingStoryIds().length }, 'waiting for tasks to drain')
    await new Promise(resolve => setTimeout(resolve, DRAIN_POLL_MS))
  }

  // 4. Wait for scheduled jobs this process is running (a crawl, a newsletter build, a cleanup batch),
  // within the same deadline, so a deploy does not cut one between its steps. One still running is
  // recorded as interrupted (one statement, never throws), so the Jobs page says why and the next
  // start can resume it (jobs/interruptedRuns.ts)
  const stillRunning = await waitForRunningJobs(drainDeadline - Date.now())
  if (stillRunning.length > 0) {
    log.warn({ jobs: stillRunning }, 'job drain timeout exceeded, proceeding with shutdown')
    await recordShutdownInterruptions(stillRunning)
  }

  // 5. Clean up task registry
  taskRegistry.destroy()

  // 6. Hand back podcast leases, so the next process can resume an episode at once ...
  try {
    const released = await releaseHeldLeases()
    if (released > 0) log.info({ released }, 'released podcast leases')
  } catch (err) {
    log.error({ err }, 'failed to release podcast leases')
  }
  // ... and job leases, so the next process can run those jobs at once rather than once the lease runs out
  try {
    const released = await releaseHeldJobLeases()
    if (released > 0) log.info({ released }, 'released job leases')
  } catch (err) {
    log.error({ err }, 'failed to release job leases')
  }

  // 7. Disconnect database
  await prisma.$disconnect()

  log.info('graceful shutdown complete')
  process.exit(0)
}

process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)

/** Reset shutdown state (for testing only). */
export function _resetShutdownState(): void {
  shuttingDown = false
}

export default app
