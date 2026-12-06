import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockAxiosPost = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({ default: { post: mockAxiosPost } }))

const mockRecordNotice = vi.hoisted(() => vi.fn())
vi.mock('../services/adminNotices.js', () => ({ recordNotice: mockRecordNotice }))

const mockPushNotice = vi.hoisted(() => vi.fn())
const CRASH_WAIT = vi.hoisted(() => 500)
vi.mock('../services/noticePush.js', () => ({
  pushNotice: mockPushNotice,
  pushDeadline: (kind: string) => (kind === 'process_crash' ? Date.now() + CRASH_WAIT : null),
}))

const { notify, jobFailureNotice } = await import('./notify.js')
const { config } = await import('../config.js')
const { FATAL_NOTICE_WAIT_MS } = await import('./processErrors.js')

const WEBHOOK = 'https://hooks.example.com/webhook'
const notice = {
  source: 'podcast' as const,
  severity: 'info' as const,
  kind: 'podcast_ready' as const,
  title: 'Podcast episode ready',
  message: 'Week 41, 5:42',
  link: '/admin/podcasts/pod-1',
}

describe('notify', () => {
  const originalEnv = process.env.WEBHOOK_URL

  beforeEach(() => {
    vi.clearAllMocks()
    delete process.env.WEBHOOK_URL
    mockRecordNotice.mockResolvedValue({ id: 'n-1' })
    mockAxiosPost.mockResolvedValue({ status: 200 })
    mockPushNotice.mockResolvedValue(undefined)
  })

  afterEach(() => {
    if (originalEnv !== undefined) process.env.WEBHOOK_URL = originalEnv
    else delete process.env.WEBHOOK_URL
  })

  it('records the notice and posts nothing without WEBHOOK_URL', async () => {
    await notify(notice)
    expect(mockRecordNotice).toHaveBeenCalledWith(notice, {})
    expect(mockAxiosPost).not.toHaveBeenCalled()
  })

  it('records and then forwards when WEBHOOK_URL is set, with the absolute link in the text', async () => {
    process.env.WEBHOOK_URL = WEBHOOK
    await notify(notice)
    expect(mockRecordNotice).toHaveBeenCalledOnce()
    const [url, payload] = mockAxiosPost.mock.calls[0]
    expect(url).toBe(WEBHOOK)
    expect(payload).toMatchObject({ title: notice.title, message: notice.message, source: 'podcast', severity: 'info' })
    expect(payload.text).toContain(`${config.clientUrl}/admin/podcasts/pod-1`)
    expect(payload.content).toContain(`${config.clientUrl}/admin/podcasts/pod-1`)
  })

  it('passes the record options through (insert-only)', async () => {
    await notify(notice, { reopen: false })
    expect(mockRecordNotice).toHaveBeenCalledWith(notice, { reopen: false })
  })

  it('neither forwards nor pushes an insert-only repeat that was skipped', async () => {
    process.env.WEBHOOK_URL = WEBHOOK
    mockRecordNotice.mockResolvedValueOnce(null)
    await notify(notice, { reopen: false })
    expect(mockAxiosPost).not.toHaveBeenCalled()
    expect(mockPushNotice).not.toHaveBeenCalled()
  })

  it('still posts and pushes, without a notice id, when recording fails (the database is down), and does not throw', async () => {
    process.env.WEBHOOK_URL = WEBHOOK
    mockRecordNotice.mockRejectedValueOnce(new Error('db down'))
    await expect(notify(notice)).resolves.toBeUndefined()
    expect(mockAxiosPost).toHaveBeenCalledOnce()
    expect(mockPushNotice).toHaveBeenCalledWith(notice, null, { deadline: null })
  })

  it('resolves when the post fails', async () => {
    process.env.WEBHOOK_URL = WEBHOOK
    mockAxiosPost.mockRejectedValueOnce(new Error('network error'))
    await expect(notify(notice)).resolves.toBeUndefined()
  })

  it('pushes after recording, with the recorded notice id', async () => {
    await notify(notice)
    expect(mockPushNotice).toHaveBeenCalledWith(notice, 'n-1', { deadline: null })
    expect(mockRecordNotice.mock.invocationCallOrder[0]!).toBeLessThan(mockPushNotice.mock.invocationCallOrder[0]!)
  })

  it('resolves when the push rejects (its contract broken)', async () => {
    mockPushNotice.mockRejectedValueOnce(new Error('unexpected'))
    await expect(notify(notice)).resolves.toBeUndefined()
  })

  it('runs the webhook and the push side by side, so a slow webhook does not hold up the push', async () => {
    process.env.WEBHOOK_URL = WEBHOOK
    let releaseWebhook: () => void = () => {}
    mockAxiosPost.mockReturnValueOnce(new Promise(resolve => (releaseWebhook = () => resolve({ status: 200 }))))

    const done = notify(notice)
    await vi.waitFor(() => expect(mockPushNotice).toHaveBeenCalledWith(notice, 'n-1', { deadline: null }))
    expect(mockAxiosPost).toHaveBeenCalledOnce()

    releaseWebhook()
    await expect(done).resolves.toBeUndefined()
  })

  describe('a crash (its push decision has a deadline)', () => {
    const crash = { ...notice, source: 'jobs' as const, severity: 'critical' as const, kind: 'process_crash' as const, dedupeKey: 'process-crash' }

    beforeEach(() => {
      vi.useFakeTimers()
    })

    afterEach(() => {
      vi.useRealTimers()
    })

    it('records first and pushes with the recorded id and the deadline while the database answers', async () => {
      const start = Date.now()
      await notify(crash)
      expect(mockPushNotice).toHaveBeenCalledWith(crash, 'n-1', { deadline: start + CRASH_WAIT })
      expect(mockRecordNotice.mock.invocationCallOrder[0]!).toBeLessThan(mockPushNotice.mock.invocationCallOrder[0]!)
    })

    it('stops waiting for a hanging record at the deadline and pushes without an id, well within the fatal wait', async () => {
      process.env.WEBHOOK_URL = WEBHOOK
      mockRecordNotice.mockReturnValueOnce(new Promise(() => {}))
      const start = Date.now()
      const done = notify(crash)

      await vi.advanceTimersByTimeAsync(CRASH_WAIT - 1)
      expect(mockPushNotice).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await done
      expect(mockPushNotice).toHaveBeenCalledWith(crash, null, { deadline: start + CRASH_WAIT })
      expect(Date.now() - start).toBeLessThan(FATAL_NOTICE_WAIT_MS)
      expect(mockAxiosPost).toHaveBeenCalledOnce()
    })
  })
})

describe('jobFailureNotice', () => {
  it('files newsletter and podcast jobs under their product, with its page', () => {
    expect(jobFailureNotice('generate_newsletter', 'x')).toMatchObject({ source: 'newsletter', link: '/admin/newsletters' })
    expect(jobFailureNotice('generate_podcast', 'x')).toMatchObject({ source: 'podcast', link: '/admin/podcasts' })
    expect(jobFailureNotice('publish_podcast', 'x')).toMatchObject({ source: 'podcast', link: '/admin/podcasts' })
    expect(jobFailureNotice('publish_newsletter', 'x')).toMatchObject({ source: 'newsletter', link: '/admin/newsletters' })
  })

  it('files every other job under jobs, keyed by job name', () => {
    expect(jobFailureNotice('crawl_feeds', 'timeout')).toMatchObject({
      source: 'jobs',
      severity: 'warning',
      kind: 'job_failed',
      link: '/admin/jobs',
      message: 'timeout',
      dedupeKey: 'job-failure:crawl_feeds',
    })
  })
})
