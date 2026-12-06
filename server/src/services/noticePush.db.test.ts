import { it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const { default: prisma } = await import('../lib/prisma.js')
const { describeDb, useTestDatabase } = await import('../test/db/harness.js')
const { recordNotice } = await import('./adminNotices.js')
const { pushNotice, pushStatus } = await import('./noticePush.js')
const { config } = await import('../config.js')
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
}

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
    await pushNotice(notice, first!.id, NOW)
    expect(titles()).toEqual(['Push paused until tomorrow (UTC)'])
    expect((await prisma.adminNotice.findUniqueOrThrow({ where: { id: first!.id } })).pushedAt).toBeNull()

    const other = await recordNotice({ ...notice, dedupeKey: 'job-failure:other' })
    await pushNotice(notice, other!.id, NOW)
    expect(titles()).toHaveLength(1)

    // Still unseen, but no push went out for it: its repeat pushes once the cap allows
    const repeat = await recordNotice({ ...notice, message: 'still failing' })
    await pushNotice(notice, repeat!.id, TOMORROW)
    expect(titles()).toEqual(['Push paused until tomorrow (UTC)', notice.title])
  })

  it('pushes a critical notice past the cap, counting it', async () => {
    await prisma.noticePushDay.create({ data: { day: new Date('2026-12-06T00:00:00Z'), sent: CAP + 9 } })
    const recorded = await recordNotice({ ...notice, severity: 'critical' })
    await pushNotice({ ...notice, severity: 'critical' }, recorded!.id, NOW)
    expect(titles()).toEqual([notice.title])
    expect((await days())[0]).toMatchObject({ sent: CAP + 10, pauseSent: false })
  })

  it("records a failed publish on today's row, which the status reports", async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await pushNotice(notice, null, NOW)

    const [today] = await days()
    expect(today).toMatchObject({ day: '2026-12-06', sent: 1, lastFailure: 'HTTP 401' })
    expect(today!.lastFailureAt).toEqual(NOW)
    expect(await pushStatus(NOW)).toEqual({ configured: true, cap: { sent: 1, limit: CAP }, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    // A failure older than a week is no longer shown
    expect((await pushStatus(new Date(NOW.getTime() + 8 * 24 * 60 * 60 * 1000))).lastFailure).toBeNull()
  })

  it('pushes a recorded notice once and its unseen repeat not again (the default setting, the real claim)', async () => {
    const first = await recordNotice(notice)
    await pushNotice(notice, first!.id, NOW)
    const repeat = await recordNotice({ ...notice, message: 'still failing' })
    await pushNotice(notice, repeat!.id, NOW)

    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('follows a stored override: a kind switched off pushes nothing', async () => {
    await prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: false, priority: 4 } })
    const recorded = await recordNotice(notice)
    await pushNotice(notice, recorded!.id, NOW)
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('refuses a priority outside 1–5 in the database', async () => {
    await expect(prisma.noticePushSetting.create({ data: { kind: 'job_failed', enabled: true, priority: 6 } })).rejects.toThrow()
  })
})
