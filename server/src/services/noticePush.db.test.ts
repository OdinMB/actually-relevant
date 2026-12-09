import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'fs'
import { dirname, join } from 'path'
import { fileURLToPath } from 'url'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const { default: prisma } = await import('../lib/prisma.js')
const { describeDb, useTestDatabase } = await import('../test/db/harness.js')
const { recordNotice } = await import('./adminNotices.js')
const { pushNotice, pushStatus } = await import('./noticePush.js')
const { config } = await import('../config.js')
const { notify } = await import('../lib/notify.js')
const { crashNotice, FATAL_NOTICE_WAIT_MS } = await import('../lib/processErrors.js')
const { NOTICE_KIND_IDS, kindDefault } = await import('../lib/noticeKinds.js')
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

  it("the migration gives a row still at its kind's old default the new default, keeps a chosen priority, and makes 5 a 4", async () => {
    const migration = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'prisma', 'migrations', '20261209120000_notice_push_bundle_good_news', 'migration.sql'),
      'utf8',
    )
    const updates = migration
      .replace(/--[^\n]*/g, '')
      .split(';')
      .map(s => s.trim())
      .filter(s => /^UPDATE "notice_push_settings"/.test(s))
    expect(updates.length).toBeGreaterThan(0)

    // What the old settings page saved with an on/off toggle: ADR-0089's default by severity
    // (critical 5, warning 4, info 3), and the two kinds that set their own
    const OLD_DEFAULT: Record<string, number> = {
      ...Object.fromEntries(['scheduler_start_failed', 'process_crash', 'plunk_complaint'].map(kind => [kind, 5])),
      ...Object.fromEntries(
        [
          'chain_review_waiting',
          'cleanup_result',
          'overview_recentered',
          'newsletter_sent',
          'newsletter_already_sent',
          'newsletter_uplifting_no_stories',
          'podcast_ready',
          'podcast_waiting',
          'podcast_published',
          'podcast_short_week',
          'reader_feedback',
        ].map(kind => [kind, 3]),
      ),
      newsletter_signup: 2,
    }
    const oldDefault = (kind: string) => OLD_DEFAULT[kind] ?? 4
    await prisma.noticePushSetting.createMany({
      data: NOTICE_KIND_IDS.map((kind, i) => ({ kind, enabled: i % 2 === 0, priority: oldDefault(kind) })),
    })

    for (const sql of updates) await prisma.$executeRawUnsafe(sql)

    for (const [i, kind] of NOTICE_KIND_IDS.entries()) {
      const stored = await prisma.noticePushSetting.findUniqueOrThrow({ where: { kind } })
      expect({ kind, enabled: stored.enabled, priority: stored.priority }).toEqual({ kind, enabled: i % 2 === 0, priority: kindDefault(kind).priority })
    }

    // Chosen priorities: kept, but 5 becomes 4
    await prisma.noticePushSetting.deleteMany()
    await prisma.noticePushSetting.createMany({
      data: [
        { kind: 'job_failed', enabled: true, priority: 3 },
        { kind: 'job_interrupted', enabled: true, priority: 5 },
        { kind: 'process_crash', enabled: false, priority: 4 },
        { kind: 'cleanup_result', enabled: true, priority: 5 },
      ],
    })
    for (const sql of updates) await prisma.$executeRawUnsafe(sql)
    const after = await prisma.noticePushSetting.findMany({ select: { kind: true, enabled: true, priority: true }, orderBy: { kind: 'asc' } })
    expect(after).toEqual([
      { kind: 'cleanup_result', enabled: true, priority: 4 },
      { kind: 'job_failed', enabled: true, priority: 3 },
      { kind: 'job_interrupted', enabled: true, priority: 4 },
      { kind: 'process_crash', enabled: false, priority: 4 },
    ])
  })

  it('refuses a priority outside 1–5, and a delivery other than now or bundled, in the database', async () => {
    await expect(prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 6 } })).rejects.toThrow()
    await expect(prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 2, delivery: 'later' } })).rejects.toThrow()
  })
})
