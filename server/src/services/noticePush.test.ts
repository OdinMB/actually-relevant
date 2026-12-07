import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const mockSettings = vi.hoisted(() => ({ pushSettingFor: vi.fn(), cachedPushSettingFor: vi.fn() }))
vi.mock('./noticePushSettings.js', () => mockSettings)

const mockNotices = vi.hoisted(() => ({ claimNoticePush: vi.fn(), releaseNoticePush: vi.fn() }))
vi.mock('./adminNotices.js', async importOriginal => ({
  ...(await importOriginal<typeof import('./adminNotices.js')>()),
  ...mockNotices,
}))

const mockDays = vi.hoisted(() => ({ takePushSlot: vi.fn(), claimPushPause: vi.fn(), recordPushFailure: vi.fn(), readPushDay: vi.fn() }))
vi.mock('./noticePushDays.js', () => mockDays)

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { pushNotice, pushStatus, sendTestPush, pushDeadline } = await import('./noticePush.js')
const { config } = await import('../config.js')
const { BadRequestError } = await import('../utils/errors.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

const CAP = config.notices.push.dailyCap
const NOW = new Date('2026-12-06T10:00:00Z')
const PAUSED_TITLE = 'Push paused until tomorrow (UTC)'

const notice: NoticeInput = {
  source: 'jobs',
  severity: 'warning',
  kind: 'job_failed',
  title: 'Job crawl_feeds failed',
  message: 'connection timeout',
  link: '/admin/jobs',
  dedupeKey: 'job-failure:crawl_feeds',
}

const crash: NoticeInput = {
  source: 'jobs',
  severity: 'critical',
  kind: 'process_crash',
  title: 'Server process crashed',
  message: 'uncaughtException: Error.',
  link: '/admin/jobs',
  dedupeKey: 'process-crash',
}

const CLAIM = { id: 'n-1', claimed: '2026-12-06 10:00:00', previous: null }

const titles = () => mockPublish.mock.calls.map(c => (c[0] as { title: string }).title)

const topic = process.env.NTFY_TOPIC
afterEach(() => {
  if (topic === undefined) delete process.env.NTFY_TOPIC
  else process.env.NTFY_TOPIC = topic
})

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NTFY_TOPIC = 'topic-abc'
  mockSettings.pushSettingFor.mockResolvedValue({ enabled: true, priority: 4 })
  mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: true, priority: 5 })
  mockNotices.claimNoticePush.mockResolvedValue(CLAIM)
  mockNotices.releaseNoticePush.mockResolvedValue(undefined)
  mockDays.takePushSlot.mockResolvedValue(true)
  mockDays.claimPushPause.mockResolvedValue(false)
  mockDays.recordPushFailure.mockResolvedValue(undefined)
  mockPublish.mockResolvedValue({ ok: true })
})

describe('pushNotice', () => {
  it('does nothing without a topic', async () => {
    delete process.env.NTFY_TOPIC
    await pushNotice(notice, 'n-1', { now: NOW })
    await pushNotice(crash, null, { now: NOW })
    expect(mockSettings.pushSettingFor).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it("claims the notice, takes a slot and pushes it at its kind's priority", async () => {
    mockSettings.pushSettingFor.mockResolvedValue({ enabled: true, priority: 2 })
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockSettings.pushSettingFor).toHaveBeenCalledWith('job_failed')
    expect(mockNotices.claimNoticePush).toHaveBeenCalledWith('n-1', config.notices.push.repushAfterHours)
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { critical: false, kind: 'job_failed' })
    expect(mockPublish).toHaveBeenCalledWith({ title: notice.title, message: notice.message, severity: 'warning', priority: 2, link: '/admin/jobs' })
    expect(mockNotices.releaseNoticePush).not.toHaveBeenCalled()
  })

  it('neither claims nor sends for a kind switched off', async () => {
    mockSettings.pushSettingFor.mockResolvedValue({ enabled: false, priority: 4 })
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockNotices.claimNoticePush).not.toHaveBeenCalled()
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('pushes an unknown kind by its severity, with a warning', async () => {
    await pushNotice({ ...notice, kind: 'retired_kind' as never, severity: 'critical' }, 'n-1', { now: NOW })
    expect(mockSettings.pushSettingFor).not.toHaveBeenCalled()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ priority: 5 }))
    expect(mockLog.warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'retired_kind' }), expect.stringMatching(/unknown notice kind/))

    mockPublish.mockClear()
    await pushNotice({ ...notice, kind: 'retired_kind' as never, severity: 'info' }, 'n-1', { now: NOW })
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('falls back to the setting last read (else the default) when its setting cannot be read', async () => {
    mockSettings.pushSettingFor.mockRejectedValue(new Error('db down'))
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: true, priority: 2 })
    await pushNotice({ ...notice, kind: 'reader_feedback', severity: 'info' }, 'n-1', { now: NOW })
    expect(mockSettings.cachedPushSettingFor).toHaveBeenCalledWith('reader_feedback')
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ priority: 2 }))

    mockPublish.mockClear()
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: false, priority: 2 })
    await pushNotice({ ...notice, kind: 'reader_feedback', severity: 'info' }, 'n-1', { now: NOW })
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('sends nothing and takes no slot when the claim is refused (pushed within the window, still unseen)', async () => {
    mockNotices.claimNoticePush.mockResolvedValue(null)
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('pushes without a claim when recording failed (no id)', async () => {
    await pushNotice(notice, null, { now: NOW })
    expect(mockNotices.claimNoticePush).not.toHaveBeenCalled()
    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('pushes unclaimed when the claim itself fails', async () => {
    mockNotices.claimNoticePush.mockRejectedValue(new Error('db down'))
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('asks the cap for a critical slot for a critical notice, so it publishes past the cap', async () => {
    // The ledger grants a critical slot even at slot 60 (noticePushDays tests); here the slot is granted
    await pushNotice({ ...notice, severity: 'critical' }, 'n-1', { now: NOW })
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { critical: true, kind: 'job_failed' })
    expect(titles()).toEqual([notice.title])
    expect(mockDays.claimPushPause).not.toHaveBeenCalled()
  })

  it("asks for a slot by the notice's kind; turned away by its kind's cap, it gives its claim back and sends no pause", async () => {
    mockDays.takePushSlot.mockResolvedValue(false)
    await pushNotice({ ...notice, kind: 'reader_feedback', severity: 'info' }, 'n-1', { now: NOW })
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { critical: false, kind: 'reader_feedback' })
    expect(mockNotices.releaseNoticePush).toHaveBeenCalledWith(CLAIM)
    expect(mockPublish).not.toHaveBeenCalled()
    expect(mockLog.debug).toHaveBeenCalledWith({ kind: 'reader_feedback' }, expect.stringMatching(/daily cap/))
  })

  it('past the cap, gives the claim back and sends the pause message once, then nothing', async () => {
    mockDays.takePushSlot.mockResolvedValue(false)
    mockDays.claimPushPause.mockResolvedValueOnce(true)
    await pushNotice(notice, 'n-1', { now: NOW })
    await pushNotice(notice, 'n-2', { now: NOW })

    expect(mockNotices.releaseNoticePush).toHaveBeenCalledTimes(2)
    expect(mockNotices.releaseNoticePush).toHaveBeenCalledWith(CLAIM)
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: PAUSED_TITLE, priority: 4, link: '/admin/notices' }))
    expect((mockPublish.mock.calls[0]![0] as { message: string }).message).toContain(`${CAP} pushes`)
  })

  it('past the cap without a claim (recording failed) has nothing to give back', async () => {
    mockDays.takePushSlot.mockResolvedValue(false)
    await pushNotice(notice, null, { now: NOW })
    expect(mockNotices.releaseNoticePush).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('resolves when the release fails', async () => {
    mockDays.takePushSlot.mockResolvedValue(false)
    mockNotices.releaseNoticePush.mockRejectedValue(new Error('db down'))
    await expect(pushNotice(notice, 'n-1', { now: NOW })).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.anything(), expect.stringMatching(/release/))
  })

  it("records a failed publish's short reason, and resolves", async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await expect(pushNotice(notice, 'n-1', { now: NOW })).resolves.toBeUndefined()
    expect(mockDays.recordPushFailure).toHaveBeenCalledWith('HTTP 401', NOW)
    expect(mockLog.warn).toHaveBeenCalledWith({ reason: 'HTTP 401', kind: 'job_failed' }, 'push failed')
  })

  it('resolves even when publishing throws', async () => {
    mockPublish.mockRejectedValue(new Error('contract broken'))
    await expect(pushNotice(notice, 'n-1', { now: NOW })).resolves.toBeUndefined()
  })
})

describe('pushDeadline', () => {
  it('gives a crash crashDecisionMs, and every other kind no deadline', () => {
    expect(pushDeadline('process_crash', 1_000)).toBe(1_000 + config.notices.push.crashDecisionMs)
    expect(pushDeadline('job_failed', 1_000)).toBeNull()
    expect(pushDeadline('plunk_complaint', 1_000)).toBeNull()
  })
})

describe('pushNotice with a deadline (a crash)', () => {
  const never = () => new Promise<never>(() => {})
  const WAIT = config.notices.push.crashDecisionMs

  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  /** Push the crash with a deadline from now; resolves once the push step has. */
  const pushCrash = (noticeId: string | null) => pushNotice(crash, noticeId, { now: NOW, deadline: Date.now() + WAIT })

  it('takes the normal path while the database answers: a repeat within 24 h, still unseen, does not push', async () => {
    mockNotices.claimNoticePush.mockResolvedValue(null)
    await pushCrash('n-1')
    expect(mockNotices.claimNoticePush).toHaveBeenCalledWith('n-1', config.notices.push.repushAfterHours)
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('takes the normal path while the database answers: claimed, a critical slot, the stored priority', async () => {
    mockSettings.pushSettingFor.mockResolvedValue({ enabled: true, priority: 4 })
    await pushCrash('n-1')
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { critical: true, kind: 'process_crash' })
    expect(mockPublish).toHaveBeenCalledWith({ title: crash.title, message: crash.message, severity: 'critical', priority: 4, link: '/admin/jobs' })
    expect(mockSettings.cachedPushSettingFor).not.toHaveBeenCalled()
  })

  it.each([
    ['the settings read', () => mockSettings.pushSettingFor.mockReturnValue(never())],
    ['the claim', () => mockNotices.claimNoticePush.mockReturnValue(never())],
    ['the slot', () => mockDays.takePushSlot.mockReturnValue(never())],
  ])('a database hanging at %s: publishes by the setting last read once the deadline passes', async (_, hang) => {
    hang()
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: true, priority: 3 })
    const done = pushCrash('n-1')

    await vi.advanceTimersByTimeAsync(WAIT - 1)
    expect(mockPublish).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await done
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: crash.title, priority: 3 }))
    expect(mockLog.warn).toHaveBeenCalledWith({ kind: 'process_crash' }, expect.stringMatching(/did not answer in time/))
  })

  it('a deadline already passed (recording used it up): publishes at once', async () => {
    mockSettings.pushSettingFor.mockReturnValue(never())
    const done = pushNotice(crash, null, { now: NOW, deadline: Date.now() - 1 })
    await vi.advanceTimersByTimeAsync(0)
    await done
    expect(mockPublish).toHaveBeenCalledOnce()
  })

  it('sends nothing when the database is late and the setting last read has the kind switched off', async () => {
    mockSettings.pushSettingFor.mockReturnValue(never())
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: false, priority: 5 })
    const done = pushCrash('n-1')
    await vi.advanceTimersByTimeAsync(WAIT)
    await done
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('without a deadline, waits for the database however long it takes', async () => {
    let answer: (setting: { enabled: boolean; priority: number }) => void = () => {}
    mockSettings.pushSettingFor.mockReturnValue(new Promise(resolve => (answer = resolve)))
    const done = pushNotice(notice, 'n-1', { now: NOW })
    await vi.advanceTimersByTimeAsync(10 * WAIT)
    expect(mockPublish).not.toHaveBeenCalled()
    answer({ enabled: true, priority: 4 })
    await done
    expect(mockPublish).toHaveBeenCalledOnce()
  })
})

describe('sendTestPush', () => {
  it('publishes past settings, claim and cap, and returns the result', async () => {
    expect(await sendTestPush(NOW)).toEqual({ ok: true })
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockSettings.pushSettingFor).not.toHaveBeenCalled()
    expect(mockNotices.claimNoticePush).not.toHaveBeenCalled()
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
  })

  it('returns and records a failure', async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 403' })
    expect(await sendTestPush(NOW)).toEqual({ ok: false, reason: 'HTTP 403' })
    expect(mockDays.recordPushFailure).toHaveBeenCalledWith('HTTP 403', NOW)
  })

  it('refuses while no topic is set', async () => {
    delete process.env.NTFY_TOPIC
    await expect(sendTestPush(NOW)).rejects.toBeInstanceOf(BadRequestError)
    expect(mockPublish).not.toHaveBeenCalled()
  })
})

describe('pushStatus', () => {
  it("reports whether a topic is set and today's count, past the cap when critical pushes took it there", async () => {
    mockDays.readPushDay.mockResolvedValue({ sent: CAP + 3, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    expect(await pushStatus(NOW)).toEqual({ configured: true, cap: { sent: CAP + 3, limit: CAP }, lastFailure: { at: NOW, reason: 'HTTP 401' } })
    expect(mockDays.readPushDay).toHaveBeenCalledWith(NOW)
  })

  it('reports nothing sent and no failure on a quiet day without a topic', async () => {
    delete process.env.NTFY_TOPIC
    mockDays.readPushDay.mockResolvedValue({ sent: 0, lastFailure: null })
    expect(await pushStatus(NOW)).toEqual({ configured: false, cap: { sent: 0, limit: CAP }, lastFailure: null })
  })
})
