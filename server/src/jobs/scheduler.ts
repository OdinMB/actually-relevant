import cron from 'node-cron'
import prisma from '../lib/prisma.js'
import { createLogger } from '../lib/logger.js'
import { jobFailureNotice, notify } from '../lib/notify.js'
import { config } from '../config.js'
import { JOB_HANDLERS, JOB_PIPELINE_ORDER } from './handlers.js'
import { jobTimeZone } from './jobTimeZones.js'
import { claimJobRun, finishJobRun, jobsWithLiveLease, withJobLeaseHeartbeat } from './jobLease.js'
import { isResumable, sweepInterruptedRuns } from './interruptedRuns.js'
import { memorySnapshot } from '../lib/memoryMonitor.js'
import { createRunScope, runInScope, settleRun, type RunScope, type RunUsage } from '../lib/runUsage.js'
import { chainOf } from './chainDefinitions.js'
import { clearHeldChains, resumeHeldChains } from './chains.js'

const log = createLogger('scheduler')

const tasksByName = new Map<string, cron.ScheduledTask>()
/** Fast path of the overlap guard within this process; the job lease (jobLease.ts) covers other processes. */
const runningJobs = new Set<string>()
/** The promise of each run under way in this process, which graceful shutdown awaits (waitForRunningJobs). */
const runningJobRuns = new Map<string, Promise<void>>()
/** Bumped by stopScheduler, so a catch-up chain started before it ends at its next step. */
let catchUpGeneration = 0
/** The end of the catch-up chain: each batch of catch-up runs waits for the batch before it. */
let catchUpTail: Promise<void> = Promise.resolve()
/** The second interrupted-run sweep, once a lease live at the scheduler's start would have run out. */
let interruptedRecheckTimer: NodeJS.Timeout | null = null

export async function initScheduler(): Promise<void> {
  log.info('initializing')

  const jobs = await prisma.jobRun.findMany()
  const overdue: string[] = []

  for (const job of jobs) {
    // A chain's step runs when its chain reaches it (chains.ts), never on a schedule of its own
    const chain = chainOf(job.jobName)
    if (chain) {
      log.info({ jobName: job.jobName, chain }, 'step of a chain, not scheduled on its own')
      continue
    }

    if (!job.enabled) {
      log.info({ jobName: job.jobName }, 'disabled, skipping')
      continue
    }

    const handler = JOB_HANDLERS[job.jobName]
    if (!handler) {
      log.warn({ jobName: job.jobName }, 'no handler found, skipping')
      continue
    }

    if (!cron.validate(job.cronExpression)) {
      log.error({ jobName: job.jobName, cronExpression: job.cronExpression }, 'invalid cron expression, skipping')
      continue
    }

    // Register cron job
    const task = scheduleJob(job.jobName, job.cronExpression, handler)
    tasksByName.set(job.jobName, task)
    log.info({ jobName: job.jobName, cronExpression: job.cronExpression }, 'registered')

    if (isOverdue(job)) overdue.push(job.jobName)
  }

  log.info({ jobCount: tasksByName.size }, 'ready')

  // A chain held for a step's time (chains.ts) goes on at that time, or now if it has passed
  resumeHeldChains().catch(err => log.error({ err }, 'could not set the held chains going again'))

  if (overdue.length > 0) log.info({ jobs: inPipelineOrder(overdue) }, 'overdue at boot')
  const generation = catchUpGeneration
  launchSweep(overdue, generation)
  // A run whose lease was live just now is left to its holder: the old instance during a zero-downtime
  // deploy, or a dead holder whose lease has not run out yet. Once it would have, sweep again
  if (interruptedRecheckTimer) clearTimeout(interruptedRecheckTimer)
  interruptedRecheckTimer = setTimeout(() => launchSweep([], generation), config.scheduler.leaseSeconds * 1000 + config.scheduler.interruptedRecheckSlackMs)
  interruptedRecheckTimer.unref()
}

/** Fire-and-forget sweepAndCatchUp, as at the start and from the recheck timer. */
function launchSweep(overdue: string[], generation: number): void {
  sweepAndCatchUp(overdue, generation).catch(err => {
    log.error({ err }, 'interrupted-run sweep stopped; the jobs wait for their schedule')
  })
}

/**
 * Sweep for interrupted runs (interruptedRuns.ts), then queue the jobs to resume, with `overdue`, as
 * one batch of the catch-up chain in pipeline order, a job in both once. The sweep itself never waits
 * for the chain, so it records what it finds at once.
 */
async function sweepAndCatchUp(overdue: string[], generation: number): Promise<void> {
  const resumes = await sweepInterruptedRuns(jobName => tasksByName.has(jobName))
  if (generation !== catchUpGeneration) return
  const jobs = inPipelineOrder([...new Set([...overdue, ...resumes])])
  if (jobs.length === 0) return
  log.info({ jobs }, 'catching up one after another')
  catchUpTail = catchUpTail
    .then(() => runCatchUp(jobs, generation))
    .catch(err => {
      log.error({ err }, 'catch-up stopped; the remaining jobs wait for their schedule')
    })
}

/** Sort job names by JOB_PIPELINE_ORDER; a name missing from it goes last. */
function inPipelineOrder(jobNames: string[]): string[] {
  const rank = (name: string) => {
    const index = JOB_PIPELINE_ORDER.indexOf(name)
    return index === -1 ? Infinity : index
  }
  return [...jobNames].sort((a, b) => rank(a) - rank(b))
}

/**
 * Run one catch-up batch one job at a time. Before each step the job's row is read again: a job
 * disabled meanwhile, or neither overdue nor still to resume because a run (its cron tick, or an
 * earlier batch) finished meanwhile, is skipped. A stopScheduler (a new generation) ends the chain
 * before its next step.
 */
async function runCatchUp(jobNames: string[], generation: number): Promise<void> {
  for (const jobName of jobNames) {
    if (generation !== catchUpGeneration) return
    const handler = JOB_HANDLERS[jobName]
    const job = await prisma.jobRun.findUnique({ where: { jobName } })
    const due = job && catchUpReason(job)
    if (!handler || !tasksByName.has(jobName) || !job?.enabled || !due) {
      log.info({ jobName }, 'no longer due for catch-up, skipping')
      continue
    }
    log.info({ jobName }, due === 'overdue' ? 'overdue, running now' : 'interrupted, resuming now')
    await runJob(jobName, handler)
  }
}

/** Why a job is still due for catch-up by its re-read row, or null. */
function catchUpReason(job: Parameters<typeof isOverdue>[0] & Parameters<typeof isResumable>[0]): 'overdue' | 'interrupted' | null {
  if (isOverdue(job)) return 'overdue'
  if (isResumable(job)) return 'interrupted'
  return null
}

/**
 * Overdue at boot: more than 2x the estimated interval since the last finished run. A job that
 * never finished is not overdue; it waits for its first cron tick.
 */
function isOverdue(job: { jobName: string; lastCompletedAt: Date | null; cronExpression: string }): boolean {
  if (!job.lastCompletedAt) return false

  // Simple heuristic: parse the cron to estimate interval
  // For expressions like "0 */6 * * *", the interval is ~6 hours
  // We consider a job overdue if it hasn't run in 2x the expected interval
  const intervalMs = estimateCronIntervalMs(job.cronExpression)
  if (!intervalMs) return false

  const elapsed = Date.now() - job.lastCompletedAt.getTime()
  return elapsed > intervalMs * 2
}

function estimateCronIntervalMs(cronExpr: string): number | null {
  const parts = cronExpr.split(' ')
  if (parts.length < 5) return null

  const [, hourPart = '', domPart = '', , dowPart = ''] = parts

  // Base interval from hour field
  let baseHours: number | null = null

  // "*/N" pattern → every N hours
  const everyMatch = hourPart.match(/^\*\/(\d+)$/)
  if (everyMatch) baseHours = parseInt(everyMatch[1]!)

  // "H1,H2,H3" pattern → interval between entries
  if (baseHours === null) {
    const hours = hourPart
      .split(',')
      .map(Number)
      .filter(n => !isNaN(n))
    if (hours.length >= 2) {
      baseHours = 24 / hours.length
    }
  }

  // Single hour → daily
  if (baseHours === null && /^\d+$/.test(hourPart)) baseHours = 24

  if (baseHours === null) return null

  // Factor in day-of-week restrictions
  // If only specific days are scheduled, the actual interval between
  // runs is longer than the hour-based estimate (e.g. weekly jobs)
  const dowMultiplier = estimateDowMultiplier(dowPart)

  // A fixed day of the month ("1", or "1,15") runs that many times a month: about 30 days ÷ count.
  // Without this a monthly job would read as daily and rerun at every boot after two days.
  const domMultiplier = estimateDomMultiplier(domPart)

  return baseHours * dowMultiplier * domMultiplier * 60 * 60 * 1000
}

/** Days between runs from the day-of-month field: 1 for "*", 30 ÷ count for a fixed list of days. */
function estimateDomMultiplier(domPart: string): number {
  if (!domPart || domPart === '*') return 1
  const days = domPart.split(',')
  if (!days.every(d => /^\d+$/.test(d))) return 1
  return 30 / days.length
}

/**
 * Estimate how many days between runs based on the day-of-week field.
 * Returns 1 for daily schedules, 7 for weekly, etc.
 */
function estimateDowMultiplier(dowPart: string): number {
  // "*" or missing → runs every day
  if (!dowPart || dowPart === '*') return 1

  // Count how many days per week this expression covers
  const daysPerWeek = countDaysInDowExpr(dowPart)
  if (daysPerWeek === null || daysPerWeek <= 0 || daysPerWeek >= 7) return 1

  // Average gap between runs in days
  return 7 / daysPerWeek
}

function countDaysInDowExpr(expr: string): number | null {
  const days = new Set<number>()

  for (const part of expr.split(',')) {
    // Range: "1-5"
    const rangeMatch = part.match(/^(\d+)-(\d+)$/)
    if (rangeMatch) {
      const start = parseInt(rangeMatch[1]!)
      const end = parseInt(rangeMatch[2]!)
      if (start <= end) {
        for (let d = start; d <= end; d++) days.add(d % 7)
      } else {
        // Wrap-around range: e.g., 5-2 = Fri,Sat,Sun,Mon,Tue
        for (let d = start; d <= 6; d++) days.add(d % 7)
        for (let d = 0; d <= end; d++) days.add(d % 7)
      }
      continue
    }
    // Single day: "6"
    if (/^\d+$/.test(part)) {
      days.add(parseInt(part) % 7)
      continue
    }
    // Unrecognized pattern (e.g. "*/2") → fall back
    return null
  }

  return days.size
}

/**
 * Run a job with bookkeeping, under the job's lease. Always resolves: a failure
 * of the handler or of any bookkeeping write is logged, recorded where possible,
 * and alerted, and the running mark is always removed. While another process
 * holds the lease the run is skipped quietly: nothing recorded, nothing alerted.
 */
/**
 * What became of a run: it ran and succeeded or failed (the failure recorded and alerted), or it was
 * skipped because it is already running here or another process holds its lease.
 */
export type RunOutcome = { result: 'succeeded' } | { result: 'failed'; error: string } | { result: 'skipped' }

async function runJob(jobName: string, handler: () => Promise<void>): Promise<RunOutcome> {
  if (runningJobs.has(jobName)) {
    log.warn({ jobName }, 'already running, skipping')
    return { result: 'skipped' }
  }

  runningJobs.add(jobName)
  const run = executeJob(jobName, handler).finally(() => {
    runningJobs.delete(jobName)
    runningJobRuns.delete(jobName)
  })
  runningJobRuns.set(
    jobName,
    run.then(() => undefined),
  )
  return run
}

/**
 * The run's scope for flex and spending (lib/runUsage.ts): the job's Flex switch, and its flex
 * cut-off that many hours after the start (a chain's setting, so a chain run several times a day
 * gets it on every run).
 */
async function openRunScope(jobName: string): Promise<RunScope> {
  const settings = await prisma.jobRun.findUnique({ where: { jobName }, select: { flex: true, flexHours: true } })
  return createRunScope({
    jobName,
    flex: settings?.flex === true,
    flexUntil: settings?.flexHours ? new Date(Date.now() + settings.flexHours * 60 * 60 * 1000) : null,
  })
}

/** The body of runJob: claim, run under the heartbeat in its run scope, record. Never rejects. */
async function executeJob(jobName: string, handler: () => Promise<void>): Promise<RunOutcome> {
  let scope: RunScope | null = null
  try {
    if ((await claimJobRun(jobName)) === 'held') {
      log.info({ jobName }, 'held by another process, skipping')
      return { result: 'skipped' }
    }
    const runScope = await openRunScope(jobName)
    scope = runScope
    // RSS on both lines ties a memory jump to the job that caused it (lib/memoryMonitor.ts)
    log.info({ jobName, rssMb: memorySnapshot().rssMb, flex: runScope.flex }, 'started')
    await runInScope(runScope, () => withJobLeaseHeartbeat(jobName, handler))
    const usage = await settleRun(runScope)
    await finishJobRun(jobName, null, usage, runScope.summary)
    log.info({ jobName, rssMb: memorySnapshot().rssMb, ...usageLog(usage) }, 'completed')
    return { result: 'succeeded' }
  } catch (err) {
    let errorMsg = err instanceof Error ? err.message : String(err)
    // Prisma errors include additional details in meta (e.g. raw query DB error code/message)
    if (err && typeof err === 'object' && 'code' in err && 'meta' in err) {
      const pe = err as { code: string; meta?: Record<string, unknown> }
      if (pe.meta) errorMsg += ` | Prisma ${pe.code}: ${JSON.stringify(pe.meta)}`
    }
    log.error({ jobName, err }, 'job failed')
    await recordFailure(jobName, errorMsg, scope)
    notify(jobFailureNotice(jobName, errorMsg)).catch(() => {})
    return { result: 'failed', error: errorMsg }
  }
}

/** The spending fields of a run's finish log line. */
function usageLog(usage: RunUsage) {
  return { calls: usage.calls, flexCalls: usage.flexCalls, flexFallbacks: usage.flexFallbacks, costUsd: Number(usage.costUsd.toFixed(4)) }
}

/**
 * Graceful shutdown: wait up to `timeoutMs` for the runs in progress in this process (cron ticks,
 * catch-up, manual runs) to finish, bookkeeping included. Returns the jobs still running at the
 * deadline (empty when all finished).
 */
export async function waitForRunningJobs(timeoutMs: number): Promise<string[]> {
  if (runningJobRuns.size === 0) return []
  let timer: NodeJS.Timeout | undefined
  const deadline = new Promise<void>(resolve => {
    timer = setTimeout(resolve, Math.max(0, timeoutMs))
    timer.unref()
  })
  await Promise.race([Promise.allSettled([...runningJobRuns.values()]), deadline])
  clearTimeout(timer)
  return [...runningJobRuns.keys()]
}

/**
 * Write the failure to the job row, with what the run spent up to it when it got that far, and
 * release the lease; a failed write is logged, never thrown.
 */
async function recordFailure(jobName: string, errorMsg: string, scope: RunScope | null): Promise<void> {
  try {
    await finishJobRun(jobName, errorMsg, scope ? await settleRun(scope) : null, scope?.summary ?? null)
  } catch (err) {
    log.error({ jobName, err }, 'failed to record job failure')
  }
}

/** Register the job's cron task, on its fixed time zone's clock where it has one (jobTimeZones.ts). */
function scheduleJob(jobName: string, cronExpression: string, handler: () => Promise<void>): cron.ScheduledTask {
  const tick = () => launchJob(jobName, handler)
  const timezone = jobTimeZone(jobName)
  return timezone ? cron.schedule(cronExpression, tick, { timezone }) : cron.schedule(cronExpression, tick)
}

/** Fire-and-forget trigger used by cron ticks (the boot catch-up awaits runJob in its own chain). */
function launchJob(jobName: string, handler: () => Promise<void>): void {
  runJob(jobName, handler).catch(err => {
    log.error({ jobName, err }, 'job launcher caught unexpected rejection')
  })
}

/**
 * Whether a run of the job is under way, in this process or, by a live lease, in another
 * (the admin run route answers 409 then).
 */
async function isJobRunning(jobName: string): Promise<boolean> {
  if (runningJobs.has(jobName)) return true
  return (await jobsWithLiveLease()).has(jobName)
}

// Exported for manual trigger via admin API and testing
export { runJob, runningJobs, isJobRunning, estimateCronIntervalMs }

export async function reloadJob(jobName: string): Promise<void> {
  // Stop existing task if any
  const existing = tasksByName.get(jobName)
  if (existing) existing.stop()
  tasksByName.delete(jobName)

  if (!config.scheduler.enabled) {
    log.info({ jobName }, 'scheduler disabled (SCHEDULER_ENABLED): saved, not scheduled in this process')
    return
  }

  if (chainOf(jobName)) {
    log.info({ jobName }, 'step of a chain, not scheduled on its own')
    return
  }

  // Read fresh config from DB
  const job = await prisma.jobRun.findUnique({ where: { jobName } })
  if (!job || !job.enabled) {
    log.info({ jobName }, 'job disabled or not found, unregistered')
    return
  }

  const handler = JOB_HANDLERS[jobName]
  if (!handler || !cron.validate(job.cronExpression)) {
    log.warn({ jobName }, 'no handler or invalid cron, not re-registering')
    return
  }

  const task = scheduleJob(jobName, job.cronExpression, handler)
  tasksByName.set(jobName, task)
  log.info({ jobName, cronExpression: job.cronExpression }, 'reloaded')
}

// Boot retry state (startScheduler / stopScheduler)
let initRetryTimer: NodeJS.Timeout | null = null
let schedulerStopped = false

/**
 * Start the scheduler, retrying with backoff while initScheduler fails (e.g.
 * the database is down at boot). Retries forever; alerts once after
 * config.scheduler.initAlertAfterAttempts failed attempts.
 */
export function startScheduler(): void {
  if (!config.scheduler.enabled) {
    log.info('scheduler disabled (SCHEDULER_ENABLED): no job is scheduled in this process')
    return
  }
  schedulerStopped = false
  void attemptStart(1, null)
}

/**
 * One start attempt. `alertedReason` is the failure the boot alert named, once one was sent: that
 * alert usually cannot be stored (the database is what is down), so a later successful start
 * records a notice in its place.
 */
async function attemptStart(attempt: number, alertedReason: string | null): Promise<void> {
  initRetryTimer = null
  if (schedulerStopped) return

  try {
    await initScheduler()
    // A shutdown that arrived while this attempt was in flight wins
    if (schedulerStopped) {
      stopScheduler()
      return
    }
    if (alertedReason !== null) {
      log.info({ attempt }, 'scheduler started after earlier failures')
      notify({
        ...jobFailureNotice('scheduler', `scheduler started after ${attempt - 1} failed attempts: ${alertedReason}`),
        kind: 'scheduler_recovered',
        title: 'Scheduler started after failures',
        // The scheduler's kinds push fixed words: no job's name
        pushFill: undefined,
      }).catch(() => {})
    }
    return
  } catch (err) {
    const { initRetryBaseMs, initRetryMaxMs, initAlertAfterAttempts } = config.scheduler
    const delayMs = Math.min(initRetryBaseMs * 2 ** (attempt - 1), initRetryMaxMs)
    log.error({ err, attempt, retryInMs: delayMs }, 'scheduler initialization failed, retrying')

    let nowAlerted = alertedReason
    if (alertedReason === null && attempt >= initAlertAfterAttempts) {
      const reason = err instanceof Error ? err.message : String(err)
      nowAlerted = reason
      const retryMinutes = Math.round(initRetryMaxMs / 60_000)
      notify({
        ...jobFailureNotice('scheduler', `scheduler could not start: ${reason}; retrying (backoff up to every ${retryMinutes} min)`),
        severity: 'critical',
        kind: 'scheduler_start_failed',
        title: 'Scheduler could not start',
        pushFill: undefined,
      }).catch(() => {})
    }

    if (schedulerStopped) return
    initRetryTimer = setTimeout(() => void attemptStart(attempt + 1, nowAlerted), delayMs)
    initRetryTimer.unref()
  }
}

export function stopScheduler(): void {
  schedulerStopped = true
  catchUpGeneration++
  // The old chain ends at its next step; a later start does not queue behind it
  catchUpTail = Promise.resolve()
  if (initRetryTimer) {
    clearTimeout(initRetryTimer)
    initRetryTimer = null
  }
  if (interruptedRecheckTimer) {
    clearTimeout(interruptedRecheckTimer)
    interruptedRecheckTimer = null
  }
  // A held chain stays held in its row; the next start sets its timer again
  clearHeldChains()
  for (const task of tasksByName.values()) {
    task.stop()
  }
  tasksByName.clear()
}
