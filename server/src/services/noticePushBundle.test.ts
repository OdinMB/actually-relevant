import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const mockDays = vi.hoisted(() => ({
  claimBundlePublish: vi.fn(),
  releaseBundlePublish: vi.fn(),
  takePushSlot: vi.fn(),
  claimPushPause: vi.fn(),
  recordPushFailure: vi.fn(),
  readPushDay: vi.fn(),
  addToBundle: vi.fn(),
}))
vi.mock('./noticePushDays.js', () => mockDays)

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { publishPushBundle, bundlePush } = await import('./noticePushBundle.js')

const NOW = new Date('2026-12-06T10:50:00Z')
const AFTER_MIDNIGHT = new Date('2026-12-07T00:50:00Z')
const BUNDLE = { newsletter_sent: { full: 2, uplifting: 1 }, plunk_bounce: { '': 3 } }

const claimFor = (day: string, bundle: unknown = BUNDLE, priority = 2) => ({ day, bundle, priority, claimed: `${day} 10:50:00.123456`, previous: null })
/** Claims only for `day`, as the ledger does when only that day's bundle changed. */
const changedOn = (day: string, bundle?: unknown, priority?: number) =>
  mockDays.claimBundlePublish.mockImplementation(async (d: string) => (d === day ? claimFor(day, bundle, priority) : null))

const topic = process.env.NTFY_TOPIC
afterEach(() => {
  if (topic === undefined) delete process.env.NTFY_TOPIC
  else process.env.NTFY_TOPIC = topic
})

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NTFY_TOPIC = 'topic-abc'
  mockDays.claimBundlePublish.mockResolvedValue(null)
  mockDays.takePushSlot.mockResolvedValue(true)
  mockDays.claimPushPause.mockResolvedValue(false)
  mockDays.releaseBundlePublish.mockResolvedValue(undefined)
  mockPublish.mockResolvedValue({ ok: true })
})

describe('bundlePush', () => {
  it("lists each kind's label and count in catalog order, split by name where it has names, at the bundle's priority", () => {
    expect(bundlePush('2026-12-06', BUNDLE, 2)).toEqual({
      title: "Today's notices (UTC 2026-12-06)",
      message: 'Issue sent: 3 (Actually Relevant 2, Actually Uplifting 1)\nPermanent bounce: 3',
      priority: 2,
      link: '/admin/notices',
      sequenceId: 'actually-relevant-2026-12-06',
    })
  })

  it('prints a stored name the code does not know as "other", and leaves out kinds and counts the catalog cannot read', () => {
    const push = bundlePush(
      '2026-12-06',
      { job_failed: { crawl_feeds: 1, 'Some text a caller wrote': 2 }, retired_kind: { '': 4 }, plunk_bounce: { '': 'x' } },
      1,
    )
    expect(push?.message).toBe('Job failed: 3 (Crawl Feeds 1, other 2)')
  })

  it('is nothing when the bundle holds nothing the catalog can name', () => {
    expect(bundlePush('2026-12-06', { retired_kind: { '': 4 } }, 1)).toBeNull()
    expect(bundlePush('2026-12-06', null, 1)).toBeNull()
  })
})

describe('publishPushBundle', () => {
  it('does nothing without a topic', async () => {
    delete process.env.NTFY_TOPIC
    expect(await publishPushBundle(NOW)).toEqual([])
    expect(mockDays.claimBundlePublish).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('publishes nothing and takes no slot when nothing joined since the last publish', async () => {
    expect(await publishPushBundle(NOW)).toEqual([])
    expect(mockDays.claimBundlePublish.mock.calls).toEqual([['2026-12-05'], ['2026-12-06']])
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('takes a slot for each republish and publishes the day under its sequence id, at its priority', async () => {
    changedOn('2026-12-06', BUNDLE, 1)
    expect(await publishPushBundle(NOW)).toEqual(['2026-12-06'])
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(NOW, { exempt: false, kind: 'bundle' })
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ sequenceId: 'actually-relevant-2026-12-06', priority: 1 }))
  })

  it("publishes yesterday's bundle after midnight under yesterday's date", async () => {
    changedOn('2026-12-06')
    expect(await publishPushBundle(AFTER_MIDNIGHT)).toEqual(['2026-12-06'])
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: "Today's notices (UTC 2026-12-06)", sequenceId: 'actually-relevant-2026-12-06' }))
  })

  it('gives the claim back when the cap turns it away, and sends the pause once', async () => {
    changedOn('2026-12-06')
    mockDays.takePushSlot.mockResolvedValue(false)
    mockDays.claimPushPause.mockResolvedValueOnce(true)
    await publishPushBundle(NOW)
    await publishPushBundle(NOW)

    expect(mockDays.releaseBundlePublish).toHaveBeenCalledTimes(2)
    expect(mockDays.releaseBundlePublish).toHaveBeenCalledWith(claimFor('2026-12-06'))
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: 'Push paused until tomorrow (UTC)' }))
  })

  it('lets a database error through, for the job run to fail on', async () => {
    mockDays.claimBundlePublish.mockRejectedValue(new Error('db down'))
    await expect(publishPushBundle(NOW)).rejects.toThrow('db down')
  })
})
