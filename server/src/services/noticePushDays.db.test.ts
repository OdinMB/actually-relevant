import { it, expect } from 'vitest'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { describeDb, useTestDatabase } from '../test/db/harness.js'
import { claimPushPause, readPushDay, recordPushFailure, takePushSlot } from './noticePushDays.js'

const CAP = config.notices.push.dailyCap
const FEEDBACK_CAP = config.notices.push.feedbackDailyCap
const NOW = new Date('2026-12-06T10:00:00Z')
const TOMORROW = new Date('2026-12-07T09:00:00Z')
const DAY = new Date('2026-12-06T00:00:00Z')

const OTHER = { critical: false, feedback: false }
const CRITICAL = { critical: true, feedback: false }
const FEEDBACK = { critical: false, feedback: true }

const days = async () => (await prisma.noticePushDay.findMany({ orderBy: { day: 'asc' } })).map(d => ({ ...d, day: d.day.toISOString().slice(0, 10) }))
const today = async () => (await prisma.noticePushDay.findUnique({ where: { day: DAY } }))!

/** Today's row as if `sent` pushes, `feedbackSent` of them feedback, had gone out. */
const dayAt = (sent: number, feedbackSent = 0) => prisma.noticePushDay.create({ data: { day: DAY, sent, feedbackSent } })

describeDb('notice push days (PostgreSQL)', () => {
  useTestDatabase()

  it('counts pushes per UTC day', async () => {
    await takePushSlot(NOW, OTHER)
    await takePushSlot(NOW, FEEDBACK)
    await takePushSlot(TOMORROW, OTHER)

    expect((await days()).map(d => [d.day, d.sent, d.feedbackSent, d.pauseSent])).toEqual([
      ['2026-12-06', 2, 1, false],
      ['2026-12-07', 1, 0, false],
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

  it('grants a critical push at slot 60, and counts it', async () => {
    await dayAt(CAP + 9)
    expect(await takePushSlot(NOW, CRITICAL)).toBe(true)
    expect((await today()).sent).toBe(CAP + 10)
    expect(await takePushSlot(NOW, OTHER)).toBe(false)
  })

  it('refuses the 11th feedback push without taking a shared slot', async () => {
    await dayAt(FEEDBACK_CAP, FEEDBACK_CAP)
    expect(await takePushSlot(NOW, FEEDBACK)).toBe(false)
    expect(await today()).toMatchObject({ sent: FEEDBACK_CAP, feedbackSent: FEEDBACK_CAP })
    // Other kinds still have the rest of the cap
    expect(await takePushSlot(NOW, OTHER)).toBe(true)
  })

  it('refuses feedback once the shared cap is full, even under its own', async () => {
    await dayAt(CAP, 2)
    expect(await takePushSlot(NOW, FEEDBACK)).toBe(false)
    expect((await today()).feedbackSent).toBe(2)
  })

  it('never grants more than the cap when many processes take the last slots at once', async () => {
    await dayAt(CAP - 3)
    const results = await Promise.all(Array.from({ length: 8 }, () => takePushSlot(NOW, OTHER)))
    expect(results.filter(Boolean)).toHaveLength(3)
    expect((await today()).sent).toBe(CAP)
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
    expect(await today()).toMatchObject({ sent: 0, feedbackSent: 0, pauseSent: false, lastFailure: 'timed out' })
  })
})
