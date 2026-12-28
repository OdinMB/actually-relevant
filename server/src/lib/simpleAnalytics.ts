import { config } from '../config.js'
import { createLogger } from './logger.js'

const log = createLogger('simple-analytics')

/**
 * What Simple Analytics reads as a robot's user agent: one that names a bot, spider, crawler or agent,
 * or an HTTP library's default. It leaves such an event out.
 */
export const ROBOT_UA = /bot|spider|crawl|agent|node-fetch|undici|axios|curl/i

const ROBOT_WORDS = /bot|spider|crawl(er)?|agent/gi

/**
 * The user agent the server's events carry: the site's name in one word and its address, from the site
 * profile. Never the crawler's token, which a fork often ends in "Bot" (`ClimateDeskBot`): a robot word
 * in the name is dropped, and an address holding one is left out, so the events are always counted.
 */
export function serverUserAgent(site: { name: string; siteUrl: string }): string {
  const product = `${site.name.replace(ROBOT_WORDS, '').replace(/[^A-Za-z0-9]/g, '')}Server/1.0`
  const comment = ` (+${site.siteUrl}/)`
  return ROBOT_UA.test(comment) ? product : product + comment
}

/** How the server identifies itself in each event (`serverUserAgent`). */
export const SERVER_USER_AGENT = serverUserAgent(config.site)

/** A Simple Analytics event: a name of letters, digits and underscores, and flat metadata without empty values. */
export interface AnalyticsEvent {
  event: string
  metadata: Record<string, string | number | boolean>
}

const HOUR_MS = 60 * 60 * 1000

/** This process's current hour: events sent, and whether it has warned yet. */
const hour = { start: 0, sent: 0, failureWarned: false, capWarned: false }

function currentHour(now: number): typeof hour {
  if (now - hour.start >= HOUR_MS) Object.assign(hour, { start: now, sent: 0, failureWarned: false, capWarned: false })
  return hour
}

/** The first failure of an hour is a warning, the rest go to debug, so an outage writes one line an hour. */
function logFailure(current: typeof hour, details: Record<string, unknown>): void {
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
 * work alive for seconds after its response. Drops the event once the hour's cap is reached.
 */
export async function sendAnalyticsEvent({ event, metadata }: AnalyticsEvent): Promise<void> {
  const current = currentHour(Date.now())
  if (current.sent >= config.simpleAnalytics.maxEventsPerHour) {
    if (!current.capWarned) {
      current.capWarned = true
      log.warn({ cap: config.simpleAnalytics.maxEventsPerHour }, 'hourly cap of usage events reached; the rest of this hour is not counted')
    }
    return
  }
  current.sent++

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
  Object.assign(hour, { start: 0, sent: 0, failureWarned: false, capWarned: false })
}
