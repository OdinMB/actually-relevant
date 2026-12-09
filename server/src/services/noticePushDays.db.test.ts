import { describe, it, expect } from 'vitest'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { describeDb, useTestDatabase } from '../test/db/harness.js'
import { addToBundle, claimBundlePublish, claimPushPause, readPushDay, recordPushFailure, releaseBundlePublish, takePushSlot } from './noticePushDays.js'

const CAP = config.notices.push.dailyCap
const KIND_CAPS: [string, number][] = Object.entries(config.notices.push.kindDailyCaps)
const NOW = new Date('2026-12-06T10:00:00Z')
const TOMORROW = new Date('2026-12-07T09:00:00Z')
const DAY = new Date('2026-12-06T00:00:00Z')

const OTHER = { exempt: false, kind: 'job_failed' }
// A push at priority 3 or above
const EXEMPT = { exempt: true, kind: 'process_crash' }
const capped = (kind: string) => ({ exempt: false, kind })

const days = async () => (await prisma.noticePushDay.findMany({ orderBy: { day: 'asc' } })).map(d => ({ ...d, day: d.day.toISOString().slice(0, 10) }))
const today = async () => (await prisma.noticePushDay.findUnique({ where: { day: DAY } }))!

/** Today's row as if `sent` pushes, `kindSent` of them by kind, had gone out. */
const dayAt = (sent: number, kindSent: Record<string, number> = {}) => prisma.noticePushDay.create({ data: { day: DAY, sent, kindSent } })

describeDb('notice push days (PostgreSQL)', () => {
  useTestDatabase()

  it('counts pushes per UTC day, and by kind', async () => {
    await takePushSlot(NOW, OTHER)
    await takePushSlot(NOW, capped('reader_feedback'))
    await takePushSlot(NOW, OTHER)
    await takePushSlot(TOMORROW, OTHER)

    expect((await days()).map(d => [d.day, d.sent, d.kindSent, d.pauseSent])).toEqual([
      ['2026-12-06', 3, { job_failed: 2, reader_feedback: 1 }, false],
      ['2026-12-07', 1, { job_failed: 1 }, false],
    ])
  })

  it('prunes day rows older than 30 days with each count', async () => {
    await prisma.noticePushDay.createMany({
      data: [
        { day: new Date('2026-11-05T00:00:00Z'), sent: 3 },
        { day: new Date('2026-11-06T00:00:00Z'), sent: 4 },
      ],
    })
    await takePushSlot(NOW, OTHER)
    expect((await days()).map(d => d.day)).toEqual(['2026-11-06', '2026-12-06'])
  })

  it('refuses a push once the cap is full, and takes nothing for it', async () => {
    await dayAt(CAP - 1)
    expect(await takePushSlot(NOW, OTHER)).toBe(true)
    expect(await takePushSlot(NOW, OTHER)).toBe(false)
    expect((await today()).sent).toBe(CAP)
  })

  it('grants an exempt push at slot 60, and counts it', async () => {
    await dayAt(CAP + 9)
    expect(await takePushSlot(NOW, EXEMPT)).toBe(true)
    expect((await today()).sent).toBe(CAP + 10)
    expect(await takePushSlot(NOW, OTHER)).toBe(false)
  })

  it.each(KIND_CAPS)('refuses %s past its own cap of %i without taking a shared slot', async (kind, cap) => {
    await dayAt(cap, { [kind]: cap })
    expect(await takePushSlot(NOW, capped(kind))).toBe(false)
    expect(await today()).toMatchObject({ sent: cap, kindSent: { [kind]: cap } })
    // Other kinds, capped ones included, still have the rest of the cap
    expect(await takePushSlot(NOW, OTHER)).toBe(true)
    for (const [other] of KIND_CAPS.filter(([k]) => k !== kind)) expect(await takePushSlot(NOW, capped(other))).toBe(true)
  })

  it.each(KIND_CAPS)('refuses %s once the shared cap is full, even under its own', async kind => {
    await dayAt(CAP, { [kind]: 2 })
    expect(await takePushSlot(NOW, capped(kind))).toBe(false)
    expect((await today()).kindSent).toEqual({ [kind]: 2 })
  })

  it('never grants more than the cap when many processes take the last slots at once', async () => {
    await dayAt(CAP - 3)
    const results = await Promise.all(Array.from({ length: 8 }, () => takePushSlot(NOW, OTHER)))
    expect(results.filter(Boolean)).toHaveLength(3)
    expect((await today()).sent).toBe(CAP)
  })

  it.each(KIND_CAPS)('never grants %s more than its cap when many processes take its last slots at once', async (kind, cap) => {
    await dayAt(cap - 2, { [kind]: cap - 2 })
    const results = await Promise.all(Array.from({ length: 6 }, () => takePushSlot(NOW, capped(kind))))
    expect(results.filter(Boolean)).toHaveLength(2)
    expect(await today()).toMatchObject({ sent: cap, kindSent: { [kind]: cap } })
  })

  it('grants the pause once, and only once the cap is full', async () => {
    await dayAt(CAP - 1)
    expect(await claimPushPause(NOW)).toBe(false)
    await takePushSlot(NOW, OTHER)
    const claims = await Promise.all([claimPushPause(NOW), claimPushPause(NOW), claimPushPause(NOW)])
    expect(claims.filter(Boolean)).toHaveLength(1)
    expect((await today()).pauseSent).toBe(true)
    // A day without a row has nothing to pause
    expect(await claimPushPause(TOMORROW)).toBe(false)
  })

  it("records a failure on today's row, which readPushDay reports for a week", async () => {
    await takePushSlot(NOW, OTHER)
    await recordPushFailure('HTTP 401', NOW)

    expect(await today()).toMatchObject({ sent: 1, lastFailure: 'HTTP 401', lastFailureAt: NOW })
    expect(await readPushDay(NOW)).toEqual({ sent: 1, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    expect((await readPushDay(new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000))).lastFailure).toBeNull()
  })

  it('records a failure on a day with no pushes yet', async () => {
    await recordPushFailure('timed out', NOW)
    expect(await today()).toMatchObject({ sent: 0, kindSent: {}, pauseSent: false, lastFailure: 'timed out' })
  })

  describe('the bundle', () => {
    const DAY_KEY = '2026-12-06'

    it('counts bundled notices by kind and name, keeps the highest priority, and marks the bundle changed', async () => {
      await addToBundle(NOW, 'newsletter_sent', 'full', 1)
      await Promise.all([
        addToBundle(NOW, 'newsletter_sent', 'full', 1),
        addToBundle(NOW, 'newsletter_sent', 'uplifting', 2),
        addToBundle(NOW, 'plunk_bounce', '', 1),
      ])

      const row = await today()
      expect(row.bundle).toEqual({ newsletter_sent: { full: 2, uplifting: 1 }, plunk_bounce: { '': 1 } })
      expect(row.bundlePriority).toBe(2)
      expect(row.bundleChangedAt).not.toBeNull()
      // Bundling pushes nothing: the cap's count is untouched
      expect(row.sent).toBe(0)
    })

    it('claims a publish only when something joined since the last one, once when many processes claim at once', async () => {
      expect(await claimBundlePublish(DAY_KEY)).toBeNull()
      await addToBundle(NOW, 'plunk_bounce', '', 2)

      const claims = await Promise.all(Array.from({ length: 4 }, () => claimBundlePublish(DAY_KEY)))
      expect(claims.filter(Boolean)).toHaveLength(1)
      expect(claims.find(Boolean)).toMatchObject({ day: DAY_KEY, bundle: { plunk_bounce: { '': 1 } }, priority: 2, previous: null })
      expect(await claimBundlePublish(DAY_KEY)).toBeNull()

      await addToBundle(NOW, 'plunk_bounce', '', 1)
      expect((await claimBundlePublish(DAY_KEY))?.bundle).toEqual({ plunk_bounce: { '': 2 } })
    })

    it('puts the mark back on release, so the next tick publishes again; a stale release changes nothing', async () => {
      await addToBundle(NOW, 'cleanup_result', '', 1)
      const first = (await claimBundlePublish(DAY_KEY))!
      await releaseBundlePublish(first)
      expect((await today()).bundlePublishedAt).toBeNull()

      const second = await claimBundlePublish(DAY_KEY)
      expect(second).not.toBeNull()
      await releaseBundlePublish(first)
      expect(await claimBundlePublish(DAY_KEY)).toBeNull()
    })
  })
})
