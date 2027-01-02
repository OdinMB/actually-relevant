/**
 * Daily totals of outside calls of the public API and of widget views (.context/public-website.md,
 * "Usage counting"): counted in memory, added to the database every minute and at shutdown, read by
 * the admin's "API usage" page. An IP address is never stored: a day's addresses are told apart in
 * memory by a hash with a random salt, and only their number and the busiest one's requests are kept.
 */
import { createHmac, randomBytes } from 'node:crypto'
import { isIPv6 } from 'node:net'
import { Prisma } from '@prisma/client'
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import prisma from '../lib/prisma.js'
import type { UsageEvent } from '../lib/usageEvents.js'

const log = createLogger('api-usage')

const DAY_MS = 24 * 60 * 60 * 1000

type Totals = Map<string, { day: string; event: UsageEvent; program: string; requests: number }>

interface DayCallers {
  salt: Buffer
  /** Requests and program per hashed address. */
  addresses: Map<string, { requests: number; program: string }>
  /** The names stored so far today; past the cap a new one is counted as `other`, so made-up names cannot fill the table. */
  names: Set<string>
}

/** Counted since the last write. */
let pending: Totals = new Map()
/** Today's callers, and the day before's until they are written. */
const days = new Map<string, DayCallers>()
let prunedOn = ''
let failing = false

const isoDay = (date: Date) => date.toISOString().slice(0, 10)

function callersOf(day: string): DayCallers {
  let callers = days.get(day)
  if (!callers) {
    callers = { salt: randomBytes(32), addresses: new Map(), names: new Set() }
    days.set(day, callers)
  }
  return callers
}

/** The network an IPv6 caller's addresses share (its first four groups), since one caller can use any of them; an IPv4 address as it is. */
function network(ip: string): string {
  if (!isIPv6(ip) || ip.includes('.')) return ip
  const [head = '', tail] = ip.split('::')
  const groups = head.split(':').filter(Boolean)
  const after = tail?.split(':').filter(Boolean) ?? []
  const full = tail === undefined ? groups : [...groups, ...Array<string>(8 - groups.length - after.length).fill('0'), ...after]
  return full.slice(0, 4).join(':')
}

function knownName(names: Set<string>, kind: 'caller' | 'program', name: string): string {
  const key = `${kind} ${name}`
  if (names.has(key)) return name
  if (names.size >= config.apiUsage.maxNamesPerDay) return 'other'
  names.add(key)
  return name
}

/** Count one finished request. Memory only, so it cannot delay or fail the request. */
export function recordUsage(event: UsageEvent, { ip, program: rawProgram }: { ip: string | undefined; program: string }, now = new Date()): void {
  const day = isoDay(now)
  const { salt, addresses, names } = callersOf(day)
  const program = knownName(names, 'program', rawProgram)
  const caller = knownName(names, 'caller', event.caller)

  const key = [day, event.kind, event.route, caller, program, event.status].join(' ')
  const total = pending.get(key)
  if (total) total.requests++
  else pending.set(key, { day, event: { ...event, caller }, program, requests: 1 })

  if (event.kind !== 'api' || !ip) return
  const hash = createHmac('sha256', salt).update(network(ip)).digest('base64')
  const address = addresses.get(hash)
  if (address) address.requests++
  else if (addresses.size < config.apiUsage.maxAddressesPerDay) addresses.set(hash, { requests: 1, program })
}

function totalsStatement(totals: Totals): Prisma.PrismaPromise<number> {
  const rows = [...totals.values()].map(
    ({ day, event, program, requests }) => Prisma.sql`(${day}::date, ${event.kind}, ${event.route}, ${event.caller}, ${program}, ${event.status}, ${requests})`,
  )
  return prisma.$executeRaw`
    INSERT INTO api_usage_days (day, kind, route, caller, program, status, requests)
    VALUES ${Prisma.join(rows)}
    ON CONFLICT (day, kind, route, caller, program, status)
    DO UPDATE SET requests = api_usage_days.requests + EXCLUDED.requests`
}

/** A restart counts a day's addresses anew, so the higher figure stays: both are "at least". */
function addressesStatement(day: string, { addresses }: DayCallers): Prisma.PrismaPromise<number> | null {
  let busiest = { requests: 0, program: '' }
  for (const address of addresses.values()) if (address.requests > busiest.requests) busiest = address
  if (addresses.size === 0) return null
  return prisma.$executeRaw`
    INSERT INTO api_usage_day_addresses AS d (day, addresses, busiest_requests, busiest_program)
    VALUES (${day}::date, ${addresses.size}, ${busiest.requests}, ${busiest.program})
    ON CONFLICT (day) DO UPDATE SET
      addresses = GREATEST(d.addresses, EXCLUDED.addresses),
      busiest_program = CASE WHEN EXCLUDED.busiest_requests > d.busiest_requests THEN EXCLUDED.busiest_program ELSE d.busiest_program END,
      busiest_requests = GREATEST(d.busiest_requests, EXCLUDED.busiest_requests)`
}

/** Put totals whose write failed back among the pending ones. */
function restore(totals: Totals): void {
  for (const [key, total] of totals) {
    const newer = pending.get(key)
    if (newer) newer.requests += total.requests
    else pending.set(key, total)
  }
}

/** Add what was counted since the last write to the database, in one transaction. Never throws: a failed write is tried again with the next one. */
export async function flushApiUsage(now = new Date()): Promise<void> {
  if (pending.size === 0) return
  const totals = pending
  pending = new Map()
  const today = isoDay(now)
  const written = [...days.keys()]
  try {
    const addressWrites = written.map(day => addressesStatement(day, callersOf(day))).filter(statement => statement !== null)
    await prisma.$transaction([totalsStatement(totals), ...addressWrites])
  } catch (err) {
    restore(totals)
    // One line for an outage, however long
    log[failing ? 'debug' : 'warn']({ err }, 'API usage not written; trying again with the next write')
    failing = true
    return
  }
  failing = false
  for (const day of written) if (day < today) days.delete(day)
  if (prunedOn !== today) await prune(today)
}

/** Delete the days past the kept ones, once a day. Never throws. */
async function prune(today: string): Promise<void> {
  const old = { where: { day: { lt: new Date(Date.parse(today) - config.apiUsage.keepDays * DAY_MS) } } }
  try {
    await prisma.$transaction([prisma.apiUsageDay.deleteMany(old), prisma.apiUsageDayAddresses.deleteMany(old)])
    prunedOn = today
  } catch (err) {
    log.warn({ err }, 'old API usage not deleted; trying again with the next write')
  }
}

let timer: NodeJS.Timeout | null = null

/** Start the periodic write (idempotent). The timer never keeps the process alive. */
export function startApiUsageWrites(): void {
  if (timer) return
  timer = setInterval(() => void flushApiUsage(), config.apiUsage.writeEveryMs)
  timer.unref()
}

/** Stop the periodic write and write what is left. */
export async function stopApiUsageWrites(): Promise<void> {
  if (timer) clearInterval(timer)
  timer = null
  await flushApiUsage()
}

type Counted = { status: number; _sum: { requests: number | null } }

const RATE_LIMITED = 429

interface Tally {
  requests: number
  /** Refused by the rate limit. */
  limited: number
}

/** Add grouped rows up under a key, keeping the order in which keys first come. */
function tally<Row extends Counted>(rows: Row[], keyOf: (row: Row) => string): Map<string, Tally & { row: Row }> {
  const tallies = new Map<string, Tally & { row: Row }>()
  for (const row of rows) {
    const key = keyOf(row)
    const entry = tallies.get(key) ?? { requests: 0, limited: 0, row }
    const requests = row._sum.requests ?? 0
    entry.requests += requests
    if (row.status === RATE_LIMITED) entry.limited += requests
    tallies.set(key, entry)
  }
  return tallies
}

const mostFirst = (a: { requests: number }, b: { requests: number }) => b.requests - a.requests

/** What the last `dayCount` UTC days counted, today included, up to the last write (`ApiUsageOverview` in shared/types). */
export async function getApiUsage(dayCount: number, now = new Date()) {
  const day = { gte: new Date(Date.parse(isoDay(now)) - (dayCount - 1) * DAY_MS) }
  const _sum = { requests: true } as const
  const [byDay, byCaller, byRoute, byWidgetSite, addresses] = await Promise.all([
    prisma.apiUsageDay.groupBy({ by: ['day', 'kind', 'status'], where: { day }, _sum }),
    prisma.apiUsageDay.groupBy({ by: ['caller', 'program', 'status'], where: { day, kind: 'api' }, _sum }),
    prisma.apiUsageDay.groupBy({ by: ['route', 'status'], where: { day, kind: 'api' }, _sum }),
    prisma.apiUsageDay.groupBy({ by: ['caller', 'status'], where: { day, kind: 'widget' }, _sum }),
    prisma.apiUsageDayAddresses.findMany({ where: { day } }),
  ])

  const apiDays = tally(
    byDay.filter(row => row.kind === 'api'),
    row => isoDay(row.day),
  )
  const widgetDays = tally(
    byDay.filter(row => row.kind === 'widget'),
    row => isoDay(row.day),
  )
  const addressDays = new Map(addresses.map(row => [isoDay(row.day), row]))

  return {
    days: Array.from({ length: dayCount }, (_, back) => {
      const date = isoDay(new Date(now.getTime() - back * DAY_MS))
      const known = addressDays.get(date)
      return {
        day: date,
        requests: apiDays.get(date)?.requests ?? 0,
        limited: apiDays.get(date)?.limited ?? 0,
        widgetViews: widgetDays.get(date)?.requests ?? 0,
        addresses: known?.addresses ?? 0,
        busiest: known ? { requests: known.busiestRequests, program: known.busiestProgram } : null,
      }
    }),
    callers: [...tally(byCaller, row => `${row.caller} ${row.program}`).values()]
      .map(({ row, requests, limited }) => ({ caller: row.caller, program: row.program, requests, limited }))
      .sort(mostFirst),
    routes: [...tally(byRoute, row => row.route).values()].map(({ row, requests }) => ({ route: row.route, requests })).sort(mostFirst),
    widgetSites: [...tally(byWidgetSite, row => row.caller).values()]
      .map(({ row, requests }) => ({ site: row.caller, views: requests }))
      .sort((a, b) => b.views - a.views),
  }
}

/** Test-only: forget everything counted in memory. */
export function _resetApiUsage(): void {
  pending = new Map()
  days.clear()
  prunedOn = ''
  failing = false
}
