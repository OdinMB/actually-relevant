import { it, expect } from 'vitest'
import prisma from '../lib/prisma.js'
import { describeDb, useTestDatabase } from '../test/db/harness.js'
import { claimGoodNews, isStaffEmail } from './noticeGoodNews.js'

const STAFF = 'Editor@Actually-Relevant.example'

/** `n` more feedback submissions, from readers unless an address is given. */
const feedback = (n: number, email: string | null = null) =>
  prisma.feedback.createMany({ data: Array.from({ length: n }, (_, i) => ({ category: 'bug' as const, message: `m${i}`, email, ipHash: 'h' })) })

let token = 0
/** A signup, confirmed unless said otherwise. */
const signup = (email: string, confirmed = true) =>
  prisma.pendingSubscription.create({ data: { email, token: `t${token++}`, expiresAt: new Date('2027-01-01'), confirmedAt: confirmed ? new Date() : null } })

const reached = async (kind: string) => (await prisma.noticePushMilestone.findMany({ where: { kind }, orderBy: { reached: 'asc' } })).map(m => m.reached)

describeDb('good news (PostgreSQL)', () => {
  useTestDatabase()

  it('pings each of the first ten, then the milestones, each once', async () => {
    const results: (number | null)[] = []
    for (let i = 0; i < 26; i++) {
      await feedback(1)
      results.push(await claimGoodNews('reader_feedback'))
    }
    expect(results.slice(0, 10)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
    expect(results.slice(10, 24).every(r => r === null)).toBe(true)
    expect(results[24]).toBe(25)
    expect(results[25]).toBeNull()
  })

  it('fires a milestone once when many processes cross it together', async () => {
    await feedback(24)
    await claimGoodNews('reader_feedback')
    await feedback(1)
    const claims = await Promise.all(Array.from({ length: 5 }, () => claimGoodNews('reader_feedback')))
    expect(claims.filter(c => c !== null)).toEqual([25])
    expect(await reached('reader_feedback')).toContain(25)
  })

  it('fires nothing when another process claimed the milestone and has not committed yet', async () => {
    await feedback(24)
    await claimGoodNews('reader_feedback')
    await feedback(1)

    // The other process: it claimed 25 and holds its transaction open while this one claims
    let commit!: () => void
    const held = new Promise<void>(resolve => (commit = resolve))
    let claimed!: () => void
    const otherClaimed = new Promise<void>(resolve => (claimed = resolve))
    const other = prisma.$transaction(async tx => {
      await tx.$executeRaw`INSERT INTO "notice_push_milestones" ("kind", "reached") VALUES ('reader_feedback', 25)`
      claimed()
      await held
    })
    await otherClaimed

    const mine = claimGoodNews('reader_feedback')
    await new Promise(resolve => setTimeout(resolve, 200))
    commit()
    await other
    expect(await mine).toBeNull()
    expect(await reached('reader_feedback')).toContain(25)
  })

  it('records every threshold below the total on its first claim after the deploy, and pings none of them', async () => {
    await feedback(140)
    expect(await claimGoodNews('reader_feedback')).toBeNull()
    expect(await reached('reader_feedback')).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 25, 50, 100])
    await feedback(110)
    expect(await claimGoodNews('reader_feedback')).toBe(250)
  })

  it('claims a threshold skipped in a race with the next one, and pings only the larger', async () => {
    await feedback(3)
    await claimGoodNews('reader_feedback')
    await feedback(2)
    expect(await claimGoodNews('reader_feedback')).toBe(5)
    expect(await reached('reader_feedback')).toEqual([1, 2, 3, 4, 5])
  })

  it('leaves our own accounts out of every total, whatever the case of the address', async () => {
    await prisma.user.create({ data: { email: STAFF.toLowerCase(), name: 'Editor', passwordHash: 'x' } })
    await feedback(3, STAFF)
    await signup(STAFF.toUpperCase())
    expect(await claimGoodNews('reader_feedback')).toBeNull()
    expect(await claimGoodNews('newsletter_signup')).toBeNull()

    await feedback(1, 'reader@example.com')
    expect(await claimGoodNews('reader_feedback')).toBe(1)
    expect(await isStaffEmail(STAFF)).toBe(true)
    expect(await isStaffEmail('reader@example.com')).toBe(false)
    expect(await isStaffEmail(null)).toBe(false)
  })

  it('counts confirmed subscribers, each address once', async () => {
    await signup('a@example.com')
    await signup('A@example.com')
    await signup('b@example.com', false)
    expect(await claimGoodNews('newsletter_signup')).toBe(1)
    await signup('c@example.com')
    expect(await claimGoodNews('newsletter_signup')).toBe(2)
  })
})
