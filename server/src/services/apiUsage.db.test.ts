import { beforeEach, describe, expect, it, vi } from 'vitest'
import { config } from '../config.js'
import prisma from '../lib/prisma.js'
import type { UsageEvent } from '../lib/usageEvents.js'
import { describeDb, useTestDatabase } from '../test/db/harness.js'
import { _resetApiUsage, flushApiUsage, getApiUsage, recordUsage } from './apiUsage.js'

const NOW = new Date('2027-01-10T12:00:00Z')
const YESTERDAY = new Date('2027-01-09T23:59:00Z')

const call = (overrides: Partial<UsageEvent> = {}): UsageEvent => ({ kind: 'api', route: '/api/stories', caller: 'direct', status: 200, ...overrides })

function record(times: number, event = call(), from = { ip: '198.51.100.23', program: 'curl' }, at = NOW) {
  for (let i = 0; i < times; i++) recordUsage(event, from, at)
}

describeDb('API usage (PostgreSQL)', () => {
  useTestDatabase()
  beforeEach(_resetApiUsage)

  it('adds each write to the day, and answers the days, callers, routes and widget sites', async () => {
    record(3)
    await flushApiUsage(NOW)
    record(2)
    record(1, call({ status: 429 }))
    record(1, call({ route: '/api/issues', caller: 'news.example.org' }), { ip: '203.0.113.7', program: 'browser' })
    record(4, call({ kind: 'widget', caller: 'blog.example.com' }), { ip: '203.0.113.8', program: 'browser' })
    record(5, call(), undefined, YESTERDAY)
    await flushApiUsage(NOW)

    expect(await getApiUsage(3, NOW)).toEqual({
      days: [
        { day: '2027-01-10', requests: 7, limited: 1, widgetViews: 4, addresses: 2, busiest: { requests: 6, program: 'curl' } },
        { day: '2027-01-09', requests: 5, limited: 0, widgetViews: 0, addresses: 1, busiest: { requests: 5, program: 'curl' } },
        { day: '2027-01-08', requests: 0, limited: 0, widgetViews: 0, addresses: 0, busiest: null },
      ],
      callers: [
        { caller: 'direct', program: 'curl', requests: 11, limited: 1 },
        { caller: 'news.example.org', program: 'browser', requests: 1, limited: 0 },
      ],
      routes: [
        { route: '/api/stories', requests: 11 },
        { route: '/api/issues', requests: 1 },
      ],
      widgetSites: [{ site: 'blog.example.com', views: 4 }],
    })
  })

  it("keeps the higher of a day's address figures when a restart counts anew", async () => {
    record(6)
    record(1, call(), { ip: '203.0.113.7', program: 'node' })
    await flushApiUsage(NOW)
    _resetApiUsage()
    record(2, call(), { ip: '203.0.113.9', program: 'node' })
    await flushApiUsage(NOW)

    const [today] = (await getApiUsage(1, NOW)).days
    expect(today).toMatchObject({ requests: 9, addresses: 2, busiest: { requests: 6, program: 'curl' } })
  })

  it('takes the addresses of one IPv6 network for one caller', async () => {
    record(1, call(), { ip: '2001:db8:1:2::1', program: 'curl' })
    record(1, call(), { ip: '2001:db8:1:2:aaaa:bbbb:cccc:dddd', program: 'curl' })
    record(1, call(), { ip: '2001:db8:1:3::1', program: 'curl' })
    await flushApiUsage(NOW)
    expect((await getApiUsage(1, NOW)).days[0]).toMatchObject({ addresses: 2, busiest: { requests: 2 } })
  })

  it('stores no address, in any column', async () => {
    record(1)
    await flushApiUsage(NOW)
    const stored = JSON.stringify([await prisma.apiUsageDay.findMany(), await prisma.apiUsageDayAddresses.findMany()])
    expect(stored).not.toContain('198.51.100')
  })

  it('counts names past the cap of a day as other', async () => {
    for (let i = 0; i < config.apiUsage.maxNamesPerDay + 20; i++) record(1, call(), { ip: '198.51.100.23', program: `made-up-${i}` })
    await flushApiUsage(NOW)
    expect(await prisma.apiUsageDay.count()).toBeLessThanOrEqual(config.apiUsage.maxNamesPerDay)
    expect((await getApiUsage(1, NOW)).callers[0]).toMatchObject({ program: 'other' })
  })

  it('keeps what a failed write held for the next one', async () => {
    record(2)
    const failure = vi.spyOn(prisma, '$transaction').mockRejectedValueOnce(new Error('database away'))
    await flushApiUsage(NOW)
    failure.mockRestore()
    record(1)
    await flushApiUsage(NOW)
    expect((await getApiUsage(1, NOW)).days[0]).toMatchObject({ requests: 3 })
  })

  describe('old days', () => {
    it('are deleted past the kept ones', async () => {
      const old = new Date(NOW.getTime() - (config.apiUsage.keepDays + 1) * 24 * 60 * 60 * 1000)
      await prisma.apiUsageDay.create({ data: { day: old, ...call(), program: 'curl', requests: 1 } })
      record(1)
      await flushApiUsage(NOW)
      expect(await prisma.apiUsageDay.count()).toBe(1)
    })
  })
})
