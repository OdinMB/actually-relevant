import { describe, it, expect } from 'vitest'
import prisma from '../lib/prisma.js'
import { describeDb, useTestDatabase } from '../test/db/harness.js'
import { addToDigest, claimEndedWeeks, releaseDigest } from './noticePushWeeks.js'

// Week of Monday 2026-11-30 to Sunday 2026-12-06 (UTC)
const WEDNESDAY = new Date('2026-12-02T10:00:00Z')
const SUNDAY_LATE = new Date('2026-12-06T23:59:59Z')
const MONDAY_EARLY = new Date('2026-12-07T00:00:01Z')
const MONDAY_RUN = new Date('2026-12-07T07:00:00Z')
const NEXT_MONDAY_RUN = new Date('2026-12-14T07:00:00Z')

const weeks = async () => (await prisma.noticePushWeek.findMany({ orderBy: { week: 'asc' } })).map(w => ({ ...w, week: w.week.toISOString().slice(0, 10) }))

describeDb('notice push weeks (PostgreSQL)', () => {
  useTestDatabase()

  describe('addToDigest', () => {
    it('counts notices by kind and name in their UTC week, keeping the highest priority', async () => {
      await addToDigest(WEDNESDAY, 'newsletter_sent', 'full', 1)
      await Promise.all([
        addToDigest(WEDNESDAY, 'newsletter_sent', 'full', 1),
        addToDigest(WEDNESDAY, 'newsletter_sent', 'uplifting', 2),
        addToDigest(SUNDAY_LATE, 'plunk_bounce', '', 1),
      ])

      expect(await weeks()).toEqual([
        { week: '2026-11-30', bundle: { newsletter_sent: { full: 2, uplifting: 1 }, plunk_bounce: { '': 1 } }, priority: 2, publishedAt: null },
      ])
    })

    it('starts a new week at Monday 00:00 UTC', async () => {
      await addToDigest(SUNDAY_LATE, 'plunk_bounce', '', 1)
      await addToDigest(MONDAY_EARLY, 'plunk_bounce', '', 1)
      expect((await weeks()).map(w => [w.week, w.bundle])).toEqual([
        ['2026-11-30', { plunk_bounce: { '': 1 } }],
        ['2026-12-07', { plunk_bounce: { '': 1 } }],
      ])
    })

    it('prunes weeks older than 8 weeks with each add', async () => {
      await prisma.noticePushWeek.createMany({
        data: [
          { week: new Date('2026-10-05T00:00:00Z'), bundle: { plunk_bounce: { '': 1 } }, priority: 1 },
          { week: new Date('2026-10-12T00:00:00Z'), bundle: { plunk_bounce: { '': 1 } }, priority: 1 },
        ],
      })
      await addToDigest(WEDNESDAY, 'plunk_bounce', '', 1)
      expect((await weeks()).map(w => w.week)).toEqual(['2026-10-12', '2026-11-30'])
    })
  })

  describe('claimEndedWeeks', () => {
    it('claims nothing in an empty week: a week no notice joined has no digest', async () => {
      expect(await claimEndedWeeks(MONDAY_RUN)).toEqual([])
      expect(await weeks()).toEqual([])
    })

    it('never claims the week still running', async () => {
      await addToDigest(WEDNESDAY, 'plunk_bounce', '', 2)
      expect(await claimEndedWeeks(SUNDAY_LATE)).toEqual([])
      expect(await claimEndedWeeks(MONDAY_RUN)).toMatchObject([{ week: '2026-11-30', bundle: { plunk_bounce: { '': 1 } }, priority: 2 }])
    })

    it('claims a week once, even when many processes claim at once, and never again', async () => {
      await addToDigest(WEDNESDAY, 'plunk_bounce', '', 2)
      const claims = await Promise.all(Array.from({ length: 4 }, () => claimEndedWeeks(MONDAY_RUN)))
      expect(claims.flat()).toHaveLength(1)
      expect(await claimEndedWeeks(MONDAY_RUN)).toEqual([])
      expect(await claimEndedWeeks(NEXT_MONDAY_RUN)).toEqual([])
      expect((await weeks())[0]!.publishedAt).not.toBeNull()
    })

    it('after a missed Monday, claims every ended unclaimed week, oldest first, and not the running one', async () => {
      await addToDigest(WEDNESDAY, 'plunk_bounce', '', 1)
      await addToDigest(new Date('2026-12-09T10:00:00Z'), 'cleanup_result', '', 1)
      await addToDigest(new Date('2026-12-15T10:00:00Z'), 'cleanup_result', '', 1)

      expect((await claimEndedWeeks(new Date('2026-12-15T12:00:00Z'))).map(c => c.week)).toEqual(['2026-11-30', '2026-12-07'])
      expect((await weeks()).map(w => [w.week, w.publishedAt !== null])).toEqual([
        ['2026-11-30', true],
        ['2026-12-07', true],
        ['2026-12-14', false],
      ])
    })
  })

  describe('releaseDigest', () => {
    it('gives the claim back, so the next run claims the week again; a stale release changes nothing', async () => {
      await addToDigest(WEDNESDAY, 'cleanup_result', '', 1)
      const [first] = await claimEndedWeeks(MONDAY_RUN)
      await releaseDigest(first!)
      expect((await weeks())[0]!.publishedAt).toBeNull()

      const [second] = await claimEndedWeeks(MONDAY_RUN)
      expect(second).toMatchObject({ week: '2026-11-30' })
      await releaseDigest(first!)
      expect(await claimEndedWeeks(NEXT_MONDAY_RUN)).toEqual([])
    })
  })
})
