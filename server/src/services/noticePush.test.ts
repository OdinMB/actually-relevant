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

const mockWeeks = vi.hoisted(() => ({ addToDigest: vi.fn() }))
vi.mock('./noticePushWeeks.js', () => mockWeeks)

const mockGoodNews = vi.hoisted(() => ({ claimGoodNews: vi.fn() }))
vi.mock('./noticeGoodNews.js', () => mockGoodNews)

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { pushNotice, pushStatus, sendTestPush, pushDeadline } = await import('./noticePush.js')
const { config } = await import('../config.js')
const { BadRequestError } = await import('../utils/errors.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

const CAP = config.notices.push.dailyCap
const NOW = new Date('2026-12-06T10:00:00Z')
const PAUSED_TITLE = 'Push paused until tomorrow (UTC)'
const TOPIC = 'topic-abc-secret'
const TOKEN = 'tk_secret_token_value'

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
const JOB_FAILED_PUSH = { title: 'Job failed: Crawl Feeds', message: 'Its error is on the admin page.' }

const crash: NoticeInput = {
  source: 'jobs',
  severity: 'critical',
  kind: 'process_crash',
  title: 'Server process crashed',
  message: 'uncaughtException: Error.',
  link: '/admin/jobs',
  dedupeKey: 'process-crash',
}
const CRASH_TITLE = 'Server process crashed'

const feedback = (who: 'reader' | 'staff' = 'reader'): NoticeInput => ({
  source: 'feedback',
  severity: 'info',
  kind: 'reader_feedback',
  title: 'Reader feedback: Bug',
  message: 'A story',
  link: '/admin/feedback',
  pushFill: { name: 'bug', who },
})

const bounce: NoticeInput = { source: 'plunk', severity: 'warning', kind: 'plunk_bounce', title: 'Email bounced (permanent)', message: 'An email bounced.' }

const CLAIM = { id: 'n-1', claimed: '2026-12-06 10:00:00', previous: null }

const now = (priority: number) => ({ enabled: true, priority, delivery: 'now' })
const bundled = (priority: number) => ({ enabled: true, priority, delivery: 'bundled' })

const titles = () => mockPublish.mock.calls.map(c => (c[0] as { title: string }).title)

const env = { topic: process.env.NTFY_TOPIC, token: process.env.NTFY_TOKEN }
afterEach(() => {
  for (const [name, value] of [
    ['NTFY_TOPIC', env.topic],
    ['NTFY_TOKEN', env.token],
  ] as const) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
})

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NTFY_TOPIC = TOPIC
  process.env.NTFY_TOKEN = TOKEN
  mockSettings.pushSettingFor.mockResolvedValue(now(2))
  mockSettings.cachedPushSettingFor.mockReturnValue(now(3))
  mockNotices.claimNoticePush.mockResolvedValue(CLAIM)
  mockNotices.releaseNoticePush.mockResolvedValue(undefined)
  mockDays.takePushSlot.mockResolvedValue(true)
  mockDays.claimPushPause.mockResolvedValue(false)
  mockDays.recordPushFailure.mockResolvedValue(undefined)
  mockWeeks.addToDigest.mockResolvedValue(undefined)
  mockGoodNews.claimGoodNews.mockResolvedValue(null)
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

  it("claims the notice, takes a slot and pushes its kind's template at its kind's priority", async () => {
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockSettings.pushSettingFor).toHaveBeenCalledWith('job_failed')
    expect(mockNotices.claimNoticePush).toHaveBeenCalledWith('n-1', config.notices.push.repushAfterHours)
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: false, kind: 'job_failed' })
    expect(mockPublish).toHaveBeenCalledWith({ ...JOB_FAILED_PUSH, priority: 2, link: '/admin/jobs' })
    expect(mockNotices.releaseNoticePush).not.toHaveBeenCalled()
  })

  it('neither claims nor sends for a kind switched off', async () => {
    mockSettings.pushSettingFor.mockResolvedValue({ enabled: false, priority: 2, delivery: 'now' })
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockNotices.claimNoticePush).not.toHaveBeenCalled()
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('pushes nothing for a kind outside the catalog, which has no template, with a warning', async () => {
    await pushNotice({ ...notice, kind: 'retired_kind' as never, severity: 'critical' }, 'n-1', { now: NOW })
    expect(mockSettings.pushSettingFor).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
    expect(mockLog.warn).toHaveBeenCalledWith(expect.objectContaining({ kind: 'retired_kind' }), expect.stringMatching(/unknown notice kind/))
  })

  it('falls back to the setting last read (else the default) when its setting cannot be read', async () => {
    mockSettings.pushSettingFor.mockRejectedValue(new Error('db down'))
    mockSettings.cachedPushSettingFor.mockReturnValue(now(1))
    await pushNotice(notice, 'n-1', { now: NOW })
    expect(mockSettings.cachedPushSettingFor).toHaveBeenCalledWith('job_failed')
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ priority: 1 }))

    mockPublish.mockClear()
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: false, priority: 2, delivery: 'now' })
    await pushNotice(notice, 'n-1', { now: NOW })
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

  describe('says only its catalog template', () => {
    const SUBMITTED = 'The article misquotes my neighbour Jane Doe'
    const EMAIL = 'jane.doe@example.com'
    const IP = '203.0.113.42'
    const LOG_LINE = 'Error: connect ECONNREFUSED 10.0.0.5:5432 at TCPConnectWrap.afterConnect'
    const JUNK = [SUBMITTED, EMAIL, IP, LOG_LINE, 'Jane', 'ECONNREFUSED', '10.0.0.5']
    const leaky = `${SUBMITTED} (${EMAIL}, ${IP}) ${LOG_LINE}`

    const published = () => JSON.stringify(mockPublish.mock.calls)

    it.each([
      ['reader feedback', { ...feedback(), title: leaky, message: leaky }],
      ['a failed job', { ...notice, title: leaky, message: leaky }],
    ])('%s: nothing of the stored title or message reaches the push', async (_label, input) => {
      mockSettings.pushSettingFor.mockResolvedValue(now(2))
      await pushNotice(input as NoticeInput, 'n-1', { now: NOW })
      expect(mockPublish).toHaveBeenCalledOnce()
      for (const junk of JUNK) expect(published()).not.toContain(junk)
    })

    it('an early ping of reader feedback: nothing of the stored title or message reaches it', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockResolvedValue(3)
      await pushNotice({ ...feedback(), title: leaky, message: leaky }, 'n-1', { now: NOW })
      expect(titles()).toEqual(['Reader feedback #3'])
      for (const junk of JUNK) expect(published()).not.toContain(junk)
    })
  })

  describe('the cap', () => {
    it('lets a push at priority 3 or above past it: its slot is exempt, and it never sets off the pause', async () => {
      // The ledger grants an exempt slot even at slot 60 (noticePushDays tests); here the slot is granted
      mockSettings.pushSettingFor.mockResolvedValue(now(3))
      await pushNotice({ ...notice, severity: 'info' }, 'n-1', { now: NOW })
      expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: true, kind: 'job_failed' })
      expect(titles()).toEqual([JOB_FAILED_PUSH.title])
      expect(mockDays.claimPushPause).not.toHaveBeenCalled()
    })

    it('holds a critical notice of a kind set to 2 like any other: the priority decides, not the severity', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(now(2))
      await pushNotice({ ...crash }, 'n-1', { now: NOW })
      expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: false, kind: 'process_crash' })
    })

    it("turned away by its kind's cap, gives its claim back and sends no pause", async () => {
      mockDays.takePushSlot.mockResolvedValue(false)
      await pushNotice({ ...notice, kind: 'signup_queue_expired', pushFill: { count: 2 } }, 'n-1', { now: NOW })
      expect(mockNotices.releaseNoticePush).toHaveBeenCalledWith(CLAIM)
      expect(mockPublish).not.toHaveBeenCalled()
      expect(mockLog.debug).toHaveBeenCalledWith({ kind: 'signup_queue_expired' }, expect.stringMatching(/daily cap/))
    })

    it('past it, gives the claim back and sends the silent pause message once, then nothing', async () => {
      mockDays.takePushSlot.mockResolvedValue(false)
      mockDays.claimPushPause.mockResolvedValueOnce(true)
      await pushNotice(notice, 'n-1', { now: NOW })
      await pushNotice(notice, 'n-2', { now: NOW })

      expect(mockNotices.releaseNoticePush).toHaveBeenCalledTimes(2)
      expect(mockNotices.releaseNoticePush).toHaveBeenCalledWith(CLAIM)
      expect(mockPublish).toHaveBeenCalledOnce()
      expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: PAUSED_TITLE, priority: 2, link: '/admin/notices' }))
      expect((mockPublish.mock.calls[0]![0] as { message: string }).message).toContain(`${CAP} pushes`)
    })

    it('past it without a claim (recording failed) has nothing to give back', async () => {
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
  })

  describe('a bundled kind', () => {
    it('joins the week’s digest under its name at its priority, and publishes nothing on its own (no claim, no slot)', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(2))
      await pushNotice(bounce, 'n-1', { now: NOW })
      await pushNotice({ ...notice, kind: 'newsletter_sent', pushFill: { name: 'uplifting' } }, 'n-2', { now: NOW })
      expect(mockWeeks.addToDigest.mock.calls).toEqual([
        [NOW, 'plunk_bounce', '', 2],
        [NOW, 'newsletter_sent', 'uplifting', 2],
      ])
      expect(mockNotices.claimNoticePush).not.toHaveBeenCalled()
      expect(mockDays.takePushSlot).not.toHaveBeenCalled()
      expect(mockPublish).not.toHaveBeenCalled()
    })

    it('publishes nothing either when the database is too late to answer', async () => {
      vi.useFakeTimers({ now: NOW })
      try {
        mockSettings.pushSettingFor.mockReturnValue(new Promise(() => {}))
        mockSettings.cachedPushSettingFor.mockReturnValue(bundled(2))
        const done = pushNotice(bounce, 'n-1', { now: NOW, deadline: Date.now() + config.notices.push.crashDecisionMs })
        await vi.advanceTimersByTimeAsync(config.notices.push.crashDecisionMs)
        await done
        expect(mockPublish).not.toHaveBeenCalled()
      } finally {
        vi.useRealTimers()
      }
    })
  })

  describe('good news', () => {
    it("pings an early one at once at 2, as good news, under its kind's own cap, whatever its picker says", async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockResolvedValue(3)
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(mockGoodNews.claimGoodNews).toHaveBeenCalledWith('reader_feedback')
      expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: false, kind: 'reader_feedback' })
      expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: 'Reader feedback #3', priority: 2, goodNews: true }))
      expect(mockWeeks.addToDigest).not.toHaveBeenCalled()
    })

    it('pings a milestone the same way', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockResolvedValue(25)
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(titles()).toEqual(['25 feedback messages from readers'])
    })

    it('sends a ping the cap turns away to the weekly digest instead, and the pause rule', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockResolvedValue(7)
      mockDays.takePushSlot.mockResolvedValue(false)
      mockDays.claimPushPause.mockResolvedValueOnce(true)
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(mockWeeks.addToDigest).toHaveBeenCalledWith(NOW, 'reader_feedback', 'bug', 1)
      expect(titles()).toEqual([PAUSED_TITLE])
    })

    it('counts an event between thresholds in the weekly digest, by its setting', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(mockWeeks.addToDigest).toHaveBeenCalledWith(NOW, 'reader_feedback', 'bug', 1)
      expect(mockPublish).not.toHaveBeenCalled()
    })

    it('neither pings nor counts an event from one of our own accounts', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockResolvedValue(3)
      await pushNotice(feedback('staff'), 'n-1', { now: NOW })
      expect(mockGoodNews.claimGoodNews).not.toHaveBeenCalled()
      expect(mockWeeks.addToDigest).not.toHaveBeenCalled()
      expect(mockPublish).not.toHaveBeenCalled()
    })

    it('claims its threshold while the kind is off (so no stale one fires later) and publishes nothing', async () => {
      mockSettings.pushSettingFor.mockResolvedValue({ enabled: false, priority: 1, delivery: 'bundled' })
      mockGoodNews.claimGoodNews.mockResolvedValue(3)
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(mockGoodNews.claimGoodNews).toHaveBeenCalledOnce()
      expect(mockDays.takePushSlot).not.toHaveBeenCalled()
      expect(mockWeeks.addToDigest).not.toHaveBeenCalled()
      expect(mockPublish).not.toHaveBeenCalled()
    })

    it('goes on without a ping when the count cannot be read', async () => {
      mockSettings.pushSettingFor.mockResolvedValue(bundled(1))
      mockGoodNews.claimGoodNews.mockRejectedValue(new Error('db down'))
      await pushNotice(feedback(), 'n-1', { now: NOW })
      expect(mockWeeks.addToDigest).toHaveBeenCalledOnce()
      expect(mockPublish).not.toHaveBeenCalled()
    })
  })

  it("records a failed publish's short reason, and resolves", async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await expect(pushNotice(notice, 'n-1', { now: NOW })).resolves.toBeUndefined()
    expect(mockDays.recordPushFailure).toHaveBeenCalledWith('HTTP 401', NOW)
    expect(mockLog.warn).toHaveBeenCalledWith({ reason: 'HTTP 401', kind: 'job_failed' }, 'push failed')
  })

  it('never writes the topic or the token to a log line, a failed publish included', async () => {
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 401' })
    await pushNotice(notice, 'n-1', { now: NOW })
    mockPublish.mockRejectedValue(new Error('contract broken'))
    await pushNotice(notice, 'n-1', { now: NOW })

    const logged = JSON.stringify(Object.values(mockLog).flatMap(fn => fn.mock.calls))
    expect(logged.length).toBeGreaterThan(2)
    expect(logged).not.toContain(TOPIC)
    expect(logged).not.toContain(TOKEN)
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

  it('takes the normal path while the database answers: claimed, an exempt slot at 3, the stored priority', async () => {
    mockSettings.pushSettingFor.mockResolvedValue(now(3))
    await pushCrash('n-1')
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: true, kind: 'process_crash' })
    expect(mockPublish).toHaveBeenCalledWith({ title: CRASH_TITLE, message: 'Render restarts it. Details on the Jobs page.', priority: 3, link: '/admin/jobs' })
    expect(mockSettings.cachedPushSettingFor).not.toHaveBeenCalled()
  })

  it.each([
    ['the settings read', () => mockSettings.pushSettingFor.mockReturnValue(never())],
    ['the claim', () => mockNotices.claimNoticePush.mockReturnValue(never())],
    ['the slot', () => mockDays.takePushSlot.mockReturnValue(never())],
  ])('a database hanging at %s: publishes by the setting last read once the deadline passes', async (_, hang) => {
    hang()
    mockSettings.cachedPushSettingFor.mockReturnValue(now(3))
    const done = pushCrash('n-1')

    await vi.advanceTimersByTimeAsync(WAIT - 1)
    expect(mockPublish).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await done
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: CRASH_TITLE, priority: 3 }))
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
    mockSettings.cachedPushSettingFor.mockReturnValue({ enabled: false, priority: 3, delivery: 'now' })
    const done = pushCrash('n-1')
    await vi.advanceTimersByTimeAsync(WAIT)
    await done
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('without a deadline, waits for the database however long it takes', async () => {
    let answer: (setting: { enabled: boolean; priority: number; delivery: string }) => void = () => {}
    mockSettings.pushSettingFor.mockReturnValue(new Promise(resolve => (answer = resolve)))
    const done = pushNotice(notice, 'n-1', { now: NOW })
    await vi.advanceTimersByTimeAsync(10 * WAIT)
    expect(mockPublish).not.toHaveBeenCalled()
    answer(now(2))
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
  it("reports whether a topic is set and today's count, past the cap when pushes at 3 and above took it there", async () => {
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
