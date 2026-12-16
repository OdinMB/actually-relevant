import { config } from '../config.js'
import { createLogger } from './logger.js'

const log = createLogger('simple-analytics')

/**
 * How the server identifies itself in each event. Simple Analytics counts an event whose `ua` names
 * a bot, spider, crawler or agent, or is an HTTP library's default, as a robot's and leaves it out.
 */
export const SERVER_USER_AGENT = 'ActuallyRelevantServer/1.0 (+https://actuallyrelevant.news/)'

/** A Simple Analytics event: a name of letters, digits and underscores, and flat metadata without empty values. */
export interface AnalyticsEvent {
  event: string
  metadata: Record<string, string | number | boolean>
}

const HOUR_MS = 60 * 60 * 1000

/**
 * Which hourly allowance an event spends: `usage` for the API's and widget's counts, `crawlers` for
 * crawlers' visits, so a crawl cannot use up the counts of real use.
 */
export type EventBudget = 'usage' | 'crawlers'

interface Hour {
  start: number
  sent: Record<EventBudget, number>
  capWarned: Record<EventBudget, boolean>
  failureWarned: boolean
}

function freshHour(start: number): Hour {
  return { start, sent: { usage: 0, crawlers: 0 }, capWarned: { usage: false, crawlers: false }, failureWarned: false }
}

/** This process's current hour: events sent per allowance, and whether it has warned yet. */
let hour = freshHour(0)

function currentHour(now: number): Hour {
  if (now - hour.start >= HOUR_MS) hour = freshHour(now)
  return hour
}

function capOf(budget: EventBudget): number {
  return budget === 'crawlers' ? config.simpleAnalytics.maxCrawlerEventsPerHour : config.simpleAnalytics.maxEventsPerHour
}

/** The first failure of an hour is a warning, the rest go to debug, so an outage writes one line an hour. */
function logFailure(current: Hour, details: Record<string, unknown>): void {
  if (current.failureWarned) {
    log.debug(details, 'usage event not sent')
    return
  }
  current.failureWarned = true
  log.warn(details, 'usage event not sent; further failures this hour are logged at debug')
}

/**
 * Send one event to Simple Analytics' server-side endpoint
 * (https://docs.simpleanalytics.com/events/server-side). Never throws and never retries, unlike other
 * outside calls (`withRetry()`): a lost count is acceptable, and a retry would keep the request's
 * work alive for seconds after its response. Drops the event once its allowance's cap for the hour
 * is reached.
 */
export async function sendAnalyticsEvent({ event, metadata }: AnalyticsEvent, budget: EventBudget = 'usage'): Promise<void> {
  const current = currentHour(Date.now())
  const cap = capOf(budget)
  if (current.sent[budget] >= cap) {
    if (!current.capWarned[budget]) {
      current.capWarned[budget] = true
      log.warn({ budget, cap }, 'hourly cap of usage events reached; the rest of this hour is not counted')
    }
    return
  }
  current.sent[budget]++

  try {
    const response = await fetch(config.simpleAnalytics.eventsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': SERVER_USER_AGENT },
      body: JSON.stringify({ type: 'event', hostname: config.simpleAnalytics.hostname, event, ua: SERVER_USER_AGENT, metadata }),
      signal: AbortSignal.timeout(config.simpleAnalytics.timeoutMs),
    })
    await response.body?.cancel()
    if (!response.ok) logFailure(current, { event, status: response.status })
  } catch (err) {
    logFailure(current, { event, err })
  }
}

/** Test-only: start a fresh hour. */
export function _resetAnalyticsState(): void {
  hour = freshHour(0)
}
