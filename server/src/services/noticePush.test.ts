import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const mockSettingFor = vi.hoisted(() => vi.fn())
vi.mock('./noticePushSettings.js', () => ({ pushSettingFor: mockSettingFor }))

const mockClaim = vi.hoisted(() => vi.fn())
vi.mock('./adminNotices.js', async importOriginal => ({
  ...(await importOriginal<typeof import('./adminNotices.js')>()),
  claimNoticePush: mockClaim,
}))

const mockPrisma = vi.hoisted(() => ({
  $transaction: vi.fn(),
  $queryRaw: vi.fn(),
  $executeRaw: vi.fn(),
  noticePushDay: { upsert: vi.fn(), findUnique: vi.fn(), findFirst: vi.fn() },
}))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { pushNotice, pushStatus, sendTestPush, _resetPushMemory } = await import('./noticePush.js')
const { config } = await import('../config.js')
const { BadRequestError } = await import('../utils/errors.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

const CAP = config.notices.push.dailyCap
const NOW = new Date('2026-12-06T10:00:00Z')
const TOMORROW = new Date('2026-12-07T00:30:00Z')

const notice: NoticeInput = {
  source: 'jobs',
  severity: 'warning',
  kind: 'job_failed',
  title: 'Job crawl_feeds failed',
  message: 'connection timeout',
  link: '/admin/jobs',
  dedupeKey: 'job-failure:crawl_feeds',
}

/** The slot the daily-count statement hands out next. */
const slot = (sent: number) => mockPrisma.$transaction.mockResolvedValueOnce([[{ sent }], 0])

describe('pushNotice', () => {
  const topic = process.env.NTFY_TOPIC

  beforeEach(() => {
    vi.clearAllMocks()
    _resetPushMemory()
    process.env.NTFY_TOPIC = 'topic-abc'
    mockSettingFor.mockResolvedValue({ enabled: true, priority: 4 })
    mockClaim.mockResolvedValue(true)
    mockPrisma.$transaction.mockResolvedValue([[{ sent: 1 }], 0])
    mockPrisma.noticePushDay.upsert.mockResolvedValue({})
    mockPublish.mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    if (topic === undefined) delete process.env.NTFY_TOPIC
    else process.env.NTFY_TOPIC = topic
  })

  it('does nothing without a topic', async () => {
    delete process.env.NTFY_TOPIC
    await pushNotice(notice, 'n-1', NOW)
    expect(mockSettingFor).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it("claims the notice, takes a slot and pushes it at its kind's priority", async () => {
    mockSettingFor.mockResolvedValue({ enabled: true, priority: 2 })
    await pushNotice(notice, 'n-1', NOW)
    expect(mockSettingFor).toHaveBeenCalledWith('job_failed')
    expect(mockClaim).toHaveBeenCalledWith('n-1', config.notices.push.repushAfterHours)
    expect(mockPrisma.$transaction).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith({ title: notice.title, message: notice.message, severity: 'warning', priority: 2, link: '/admin/jobs' })
  })

  it('neither claims nor sends for a kind switched off', async () => {
    mockSettingFor.mockResolvedValue({ enabled: false, priority: 4 })
    await pushNotice(notice, 'n-1', NOW)
    expect(mockClaim).not.toHaveBeenCalled()
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('pushes an unknown kind by its severity, with a warning', async () => {
    await pushNotice({ ...notice, kind: 'retired_kind' as never, severity: 'critical' }, 'n-1', NOW)
    expect(mockSettingFor).not.toHaveBeenCalled()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ priority: 5 }))
    expect(mockLog.warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'retired_kind' }), expect.stringMatching(/unknown notice kind/))

    mockPublish.mockClear()
    await pushNotice({ ...notice, kind: 'retired_kind' as never, severity: 'info' }, 'n-1', NOW)
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it("falls back to the kind's default when its setting cannot be read", async () => {
    mockSettingFor.mockRejectedValue(new Error('db down'))
    await pushNotice({ ...notice, kind: 'reader_feedback', severity: 'info' }, 'n-1', NOW)
    // reader_feedback defaults to on at 3, unlike other info kinds
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ priority: 3 }))
  })

  it('sends nothing when the claim is refused (pushed within the window, still unseen)', async () => {
    mockClaim.mockResolvedValue(false)
    await pushNotice(notice, 'n-1', NOW)
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('pushes without a claim when recording failed (no id)', async () => {
    await pushNotice(notice, null, NOW)
    expect(mockClaim).not.toHaveBeenCalled()
    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('pushes unclaimed when the claim itself fails', async () => {
    mockClaim.mockRejectedValue(new Error('db down'))
    await pushNotice(notice, 'n-1', NOW)
    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('sends the notice up to the cap, then one pause message, then nothing', async () => {
    slot(CAP)
    await pushNotice(notice, 'n-1', NOW)
    expect(mockPublish).toHaveBeenLastCalledWith(expect.objectContaining({ title: notice.title }))

    slot(CAP + 1)
    await pushNotice(notice, 'n-2', NOW)
    expect(mockPublish).toHaveBeenLastCalledWith(expect.objectContaining({ title: 'Push paused until tomorrow (UTC)', priority: 4, link: '/admin/notices' }))

    slot(CAP + 2)
    await pushNotice(notice, 'n-3', NOW)
    expect(mockPublish).toHaveBeenCalledTimes(2)
  })

  it('counts in memory per UTC day while the daily count cannot be written', async () => {
    mockPrisma.$transaction.mockRejectedValue(new Error('db down'))
    for (let i = 0; i < CAP + 2; i++) await pushNotice(notice, null, NOW)

    const titles = mockPublish.mock.calls.map(c => (c[0] as { title: string }).title)
    expect(titles).toHaveLength(CAP + 1)
    expect(titles.filter(t => t === notice.title)).toHaveLength(CAP)
    expect(titles.at(-1)).toBe('Push paused until tomorrow (UTC)')

    // A new UTC day starts the count again
    mockPublish.mockClear()
    await pushNotice(notice, null, TOMORROW)
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: notice.title }))
  })

  it("records a failed publish's short reason on today's row, and resolves", async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await expect(pushNotice(notice, 'n-1', NOW)).resolves.toBeUndefined()
    const call = mockPrisma.noticePushDay.upsert.mock.calls[0]![0]
    expect(call.where.day.toISOString()).toBe('2026-12-06T00:00:00.000Z')
    expect(call.update).toEqual({ lastFailureAt: NOW, lastFailure: 'HTTP 401' })
    expect(call.create).toMatchObject({ sent: 0, lastFailureAt: NOW, lastFailure: 'HTTP 401' })
  })

  it('resolves even when the failure cannot be recorded or publishing throws', async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'timed out' })
    mockPrisma.noticePushDay.upsert.mockRejectedValue(new Error('db down'))
    await expect(pushNotice(notice, 'n-1', NOW)).resolves.toBeUndefined()

    mockPublish.mockRejectedValue(new Error('contract broken'))
    await expect(pushNotice(notice, 'n-1', NOW)).resolves.toBeUndefined()
  })
})

describe('sendTestPush', () => {
  const topic = process.env.NTFY_TOPIC

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NTFY_TOPIC = 'topic-abc'
    mockPrisma.noticePushDay.upsert.mockResolvedValue({})
  })

  afterEach(() => {
    if (topic === undefined) delete process.env.NTFY_TOPIC
    else process.env.NTFY_TOPIC = topic
  })

  it('publishes past settings, claim and cap, and returns the result', async () => {
    mockPublish.mockResolvedValue({ ok: true })
    expect(await sendTestPush(NOW)).toEqual({ ok: true })
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockSettingFor).not.toHaveBeenCalled()
    expect(mockClaim).not.toHaveBeenCalled()
    expect(mockPrisma.$transaction).not.toHaveBeenCalled()
  })

  it('returns and records a failure', async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 403' })
    expect(await sendTestPush(NOW)).toEqual({ ok: false, reason: 'HTTP 403' })
    expect(mockPrisma.noticePushDay.upsert.mock.calls[0]![0].update).toEqual({ lastFailureAt: NOW, lastFailure: 'HTTP 403' })
  })

  it('refuses while no topic is set', async () => {
    delete process.env.NTFY_TOPIC
    await expect(sendTestPush(NOW)).rejects.toBeInstanceOf(BadRequestError)
    expect(mockPublish).not.toHaveBeenCalled()
  })
})

describe('pushStatus', () => {
  const topic = process.env.NTFY_TOPIC

  beforeEach(() => {
    vi.clearAllMocks()
  })

  afterEach(() => {
    if (topic === undefined) delete process.env.NTFY_TOPIC
    else process.env.NTFY_TOPIC = topic
  })

  it("reports whether a topic is set, today's count against the cap, and the newest failure within 7 days", async () => {
    process.env.NTFY_TOPIC = 'topic-abc'
    mockPrisma.noticePushDay.findUnique.mockResolvedValue({ sent: CAP + 3 })
    mockPrisma.noticePushDay.findFirst.mockResolvedValue({ lastFailureAt: NOW, lastFailure: 'HTTP 401' })

    expect(await pushStatus(NOW)).toEqual({ configured: true, cap: { sent: CAP, limit: CAP }, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    expect(mockPrisma.noticePushDay.findUnique.mock.calls[0]![0].where.day.toISOString()).toBe('2026-12-06T00:00:00.000Z')
    const since = mockPrisma.noticePushDay.findFirst.mock.calls[0]![0].where.lastFailureAt.gte as Date
    expect(NOW.getTime() - since.getTime()).toBe(7 * 24 * 60 * 60 * 1000)
  })

  it('reports nothing sent and no failure on a quiet day without a topic', async () => {
    delete process.env.NTFY_TOPIC
    mockPrisma.noticePushDay.findUnique.mockResolvedValue(null)
    mockPrisma.noticePushDay.findFirst.mockResolvedValue(null)
    expect(await pushStatus(NOW)).toEqual({ configured: false, cap: { sent: 0, limit: CAP }, lastFailure: null })
  })
})
