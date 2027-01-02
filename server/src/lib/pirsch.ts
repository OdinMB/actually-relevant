import { config } from '../config.js'
import { createLogger } from './logger.js'

const log = createLogger('pirsch')

/** The user agent the server's events carry: the site's name in one word and its address, from the site profile. */
export function serverUserAgent(site: { name: string; siteUrl: string }): string {
  return `${site.name.replace(/[^A-Za-z0-9]/g, '')}Server/1.0 (+${site.siteUrl}/)`
}

/** How the server identifies itself in each event (`serverUserAgent`). */
export const SERVER_USER_AGENT = serverUserAgent(config.site)

/**
 * Pirsch asks for the visitor's IP address with every event. Ours carry none of anyone's: this one is
 * reserved for documentation (RFC 5737) and belongs to nobody.
 */
const NOBODYS_IP = '192.0.2.1'

/** An event the server counts: its name in the statistics, the address on our site it counts under, and flat details. */
export interface UsageEvent {
  name: string
  /** A path of our own, never the one requested. */
  path: string
  details: Record<string, string | number>
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

/** This process's counts: events sent per name on the current UTC day, and when a failure was last a warning. */
const state = { day: -1, sent: new Map<string, number>(), failureWarnedAt: -Infinity }

/** Takes one of the day's places for an event; false once its cap is reached, noted in the log the first time. */
function takePlace(name: string, now: number): boolean {
  const day = Math.floor(now / DAY_MS)
  if (day !== state.day) {
    state.day = day
    state.sent.clear()
  }
  const sent = state.sent.get(name) ?? 0
  state.sent.set(name, sent + 1)
  const cap = config.pirsch.maxEventsPerDay
  if (sent === cap) log.info({ event: name, cap }, 'daily cap of a usage event reached; the rest of the day is not counted')
  return sent < cap
}

/** The first failure of an hour is a warning, the rest go to debug, so an outage writes one line an hour. */
function logFailure(details: Record<string, unknown>): void {
  const now = Date.now()
  if (now - state.failureWarnedAt < HOUR_MS) {
    log.debug(details, 'usage event not sent')
    return
  }
  state.failureWarnedAt = now
  log.warn(details, 'usage event not sent; further failures within the hour are logged at debug')
}

/**
 * Send one event to Pirsch (https://docs.pirsch.io/get-started/backend-integration). Sends nothing
 * without `PIRSCH_ACCESS_KEY`. Never throws and never retries, unlike other outside calls
 * (`withRetry()`): a lost count is acceptable, and a retry would keep the request's work alive for
 * seconds after its response. Drops the event once the day's cap for its name is reached.
 */
export async function sendUsageEvent({ name, path, details }: UsageEvent): Promise<void> {
  const { accessKey, eventsUrl, timeoutMs } = config.pirsch
  if (!accessKey || !takePlace(name, Date.now())) return

  try {
    const response = await fetch(eventsUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessKey}` },
      body: JSON.stringify({
        event_name: name,
        event_meta: Object.fromEntries(Object.entries(details).map(([key, value]) => [key, String(value)])),
        url: config.siteUrl + path,
        ip: NOBODYS_IP,
        user_agent: SERVER_USER_AGENT,
        // Both for a server's event: it has no browser to judge, and it is not a visit
        disable_bot_filter: true,
        non_interactive: true,
      }),
      signal: AbortSignal.timeout(timeoutMs),
    })
    await response.body?.cancel()
    if (!response.ok) logFailure({ event: name, status: response.status })
  } catch (err) {
    logFailure({ event: name, err })
  }
}

/** Test-only: forget what was sent and warned about. */
export function _resetUsageState(): void {
  state.day = -1
  state.sent.clear()
  state.failureWarnedAt = -Infinity
}
