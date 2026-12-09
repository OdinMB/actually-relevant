import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const { default: prisma } = await import('../lib/prisma.js')
const { describeDb, useTestDatabase } = await import('../test/db/harness.js')
const { recordNotice } = await import('./adminNotices.js')
const { pushNotice, pushStatus } = await import('./noticePush.js')
const { config } = await import('../config.js')
const { notify } = await import('../lib/notify.js')
const { crashNotice, FATAL_NOTICE_WAIT_MS } = await import('../lib/processErrors.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

const NOW = new Date('2026-12-06T10:00:00Z')
const TOMORROW = new Date('2026-12-07T09:00:00Z')

const notice: NoticeInput = {
  source: 'jobs',
  severity: 'warning',
  kind: 'job_failed',
  title: 'Job crawl_feeds failed',
  message: 'connection timeout',
  link: '/admin/jobs',
  dedupeKey: 'job-failure:crawl_feeds',
  pushFill: { name: 'crawl_feeds' },
}
const PUSHED_TITLE = 'Job failed: Crawl Feeds'

const days = async () => (await prisma.noticePushDay.findMany({ orderBy: { day: 'asc' } })).map(d => ({ ...d, day: d.day.toISOString().slice(0, 10) }))
const titles = () => mockPublish.mock.calls.map(c => (c[0] as { title: string }).title)
const CAP = config.notices.push.dailyCap

describeDb('notice push (PostgreSQL)', () => {
  useTestDatabase()
  const topic = process.env.NTFY_TOPIC

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NTFY_TOPIC = 'topic-abc'
    mockPublish.mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    if (topic === undefined) delete process.env.NTFY_TOPIC
    else process.env.NTFY_TOPIC = topic
  })

  it('past the cap, gives the claim back and sends the pause once, so the next repeat pushes the next day', async () => {
    await prisma.noticePushDay.create({ data: { day: new Date('2026-12-06T00:00:00Z'), sent: CAP } })
    const first = await recordNotice(notice)
    await pushNotice(notice, first!.id, { now: NOW })
    expect(titles()).toEqual(['Push paused until tomorrow (UTC)'])
    expect((await prisma.adminNotice.findUniqueOrThrow({ where: { id: first!.id } })).pushedAt).toBeNull()

    const other = await recordNotice({ ...notice, dedupeKey: 'job-failure:other' })
    await pushNotice(notice, other!.id, { now: NOW })
    expect(titles()).toHaveLength(1)

    // Still unseen, but no push went out for it: its repeat pushes once the cap allows
    const repeat = await recordNotice({ ...notice, message: 'still failing' })
    await pushNotice(notice, repeat!.id, { now: TOMORROW })
    expect(titles()).toEqual(['Push paused until tomorrow (UTC)', PUSHED_TITLE])
  })

  it('pushes a notice of a kind set to 3 past the cap, counting it', async () => {
    await prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 3 } })
    await prisma.noticePushDay.create({ data: { day: new Date('2026-12-06T00:00:00Z'), sent: CAP + 9 } })
    const recorded = await recordNotice(notice)
    await pushNotice(notice, recorded!.id, { now: NOW })
    expect(titles()).toEqual([PUSHED_TITLE])
    expect((await days())[0]).toMatchObject({ sent: CAP + 10, pauseSent: false })
  })

  it('holds a critical notice of a kind at 2 to the cap', async () => {
    await prisma.noticePushDay.create({ data: { day: new Date('2026-12-06T00:00:00Z'), sent: CAP } })
    const recorded = await recordNotice({ ...notice, severity: 'critical' })
    await pushNotice({ ...notice, severity: 'critical' }, recorded!.id, { now: NOW })
    expect(titles()).toEqual(['Push paused until tomorrow (UTC)'])
  })

  it("records a failed publish on today's row, which the status reports", async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await pushNotice(notice, null, { now: NOW })

    const [today] = await days()
    expect(today).toMatchObject({ day: '2026-12-06', sent: 1, lastFailure: 'HTTP 401' })
    expect(today!.lastFailureAt).toEqual(NOW)
    expect(await pushStatus(NOW)).toEqual({ configured: true, cap: { sent: 1, limit: CAP }, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    // A failure older than a week is no longer shown
    expect((await pushStatus(new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000))).lastFailure).toBeNull()
  })

  it('pushes a recorded notice once and its unseen repeat not again (the default setting, the real claim)', async () => {
    const first = await recordNotice(notice)
    await pushNotice(notice, first!.id, { now: NOW })
    const repeat = await recordNotice({ ...notice, message: 'still failing' })
    await pushNotice(notice, repeat!.id, { now: NOW })

    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('follows a stored override: a kind switched off pushes nothing', async () => {
    await prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: false, priority: 4 } })
    const recorded = await recordNotice(notice)
    await pushNotice(notice, recorded!.id, { now: NOW })
    expect(mockPublish).not.toHaveBeenCalled()
  })

  describe('a crash (notify, with its deadline)', () => {
    const crash = () => crashNotice('uncaughtException', new Error('boom'))

    it('takes the normal path while the database answers: a repeat within 24 h, still unseen, does not push', async () => {
      await notify(crash())
      await notify(crash())

      expect(titles()).toEqual(['Server process crashed'])
      const [row] = await prisma.adminNotice.findMany()
      expect(row).toMatchObject({ count: 2, seenAt: null })
      expect(row!.pushedAt).not.toBeNull()
      expect((await days()).map(d => d.sent)).toEqual([1])
    })

    it('pushes once the deadline passes while the database hangs, well within the fatal wait', async () => {
      let locked: () => void = () => {}
      let unlock: () => void = () => {}
      const isLocked = new Promise<void>(resolve => (locked = resolve))
      const holder = prisma.$transaction(
        async tx => {
          await tx.$executeRaw`LOCK TABLE "admin_notices" IN ACCESS EXCLUSIVE MODE`
          locked()
          await new Promise<void>(resolve => (unlock = resolve))
        },
        { timeout: 10_000 },
      )
      await isLocked

      const start = Date.now()
      await notify(crash())
      const elapsed = Date.now() - start

      expect(titles()).toEqual(['Server process crashed'])
      expect(elapsed).toBeGreaterThanOrEqual(config.notices.push.crashDecisionMs - 20)
      expect(elapsed).toBeLessThan(FATAL_NOTICE_WAIT_MS)

      unlock()
      await holder
      // The record and the decision went on in the background and land once the lock is gone
      await vi.waitFor(async () => {
        expect(await prisma.adminNotice.count()).toBe(1)
        expect((await days()).map(d => d.sent)).toEqual([1])
      })
      expect(mockPublish).toHaveBeenCalledOnce()
    })
  })

  it('refuses a priority outside 1–5, and a delivery other than now or bundled, in the database', async () => {
    await expect(prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 6 } })).rejects.toThrow()
    await expect(prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 2, delivery: 'later' } })).rejects.toThrow()
  })
})
