import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const mockDays = vi.hoisted(() => ({
  takePushSlot: vi.fn(),
  claimPushPause: vi.fn(),
  recordPushFailure: vi.fn(),
  readPushDay: vi.fn(),
}))
vi.mock('./noticePushDays.js', () => mockDays)

const mockWeeks = vi.hoisted(() => ({ claimEndedWeeks: vi.fn(), releaseDigest: vi.fn(), addToDigest: vi.fn() }))
vi.mock('./noticePushWeeks.js', () => mockWeeks)

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const { publishPushDigest, digestPush, isoWeekLabel } = await import('./noticePushDigest.js')
const { siteProfile } = await import('../lib/siteProfile.js')

const MONDAY_RUN = new Date('2026-12-07T07:00:00Z')
const BUNDLE = { newsletter_sent: { full: 2, uplifting: 1 }, plunk_bounce: { '': 3 } }

const claimFor = (week: string, bundle: unknown = BUNDLE, priority = 2) => ({ week, bundle, priority, claimed: '2026-12-07 07:00:00.123456' })

const topic = process.env.NTFY_TOPIC
afterEach(() => {
  if (topic === undefined) delete process.env.NTFY_TOPIC
  else process.env.NTFY_TOPIC = topic
})

beforeEach(() => {
  vi.clearAllMocks()
  process.env.NTFY_TOPIC = 'topic-abc'
  mockWeeks.claimEndedWeeks.mockResolvedValue([])
  mockWeeks.releaseDigest.mockResolvedValue(undefined)
  mockDays.takePushSlot.mockResolvedValue(true)
  mockDays.claimPushPause.mockResolvedValue(false)
  mockDays.recordPushFailure.mockResolvedValue(undefined)
  mockPublish.mockResolvedValue({ ok: true })
})

describe('isoWeekLabel', () => {
  it.each([
    ['2026-11-30', '2026-W49'],
    ['2026-01-05', '2026-W02'],
    // A week belongs to the year of its Thursday
    ['2025-12-29', '2026-W01'],
    ['2026-12-28', '2026-W53'],
    ['2027-01-04', '2027-W01'],
    ['2021-01-04', '2021-W01'],
  ])('names the week starting %s %s', (monday, label) => {
    expect(isoWeekLabel(monday)).toBe(label)
  })
})

describe('digestPush', () => {
  it("lists each kind's label and count in catalog order, split by name where it has names, under the week's sequence id", () => {
    expect(digestPush('2026-11-30', BUNDLE, 2)).toEqual({
      title: 'Notices of the week of 2026-11-30',
      message: `Issue sent: 3 (${siteProfile.name} 2, ${siteProfile.upliftingEditionName} 1)\nPermanent bounce: 3`,
      priority: 2,
      link: '/admin/notices',
      sequenceId: 'actually-relevant-week-2026-W49',
    })
  })

  it('prints a stored name the code does not know as "other", and leaves out kinds and counts the catalog cannot read', () => {
    const push = digestPush(
      '2026-11-30',
      { job_failed: { crawl_feeds: 1, 'Some text a caller wrote': 2 }, retired_kind: { '': 4 }, plunk_bounce: { '': 'x' } },
      1,
    )
    expect(push?.message).toBe('Job failed: 3 (Crawl Feeds 1, other 2)')
  })

  it('holds the priority to 1 or 2', () => {
    expect(digestPush('2026-11-30', BUNDLE, 0)?.priority).toBe(1)
    expect(digestPush('2026-11-30', BUNDLE, 4)?.priority).toBe(2)
  })

  it('is nothing when the week holds nothing the catalog can name', () => {
    expect(digestPush('2026-11-30', { retired_kind: { '': 4 } }, 1)).toBeNull()
    expect(digestPush('2026-11-30', null, 1)).toBeNull()
  })
})

describe('publishPushDigest', () => {
  it('does nothing without a topic', async () => {
    delete process.env.NTFY_TOPIC
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])
    expect(mockWeeks.claimEndedWeeks).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('publishes nothing and takes no slot when no ended week holds a notice', async () => {
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])
    expect(mockWeeks.claimEndedWeeks).toHaveBeenCalledWith(MONDAY_RUN)
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it("takes a slot in the day's cap and publishes the week under its sequence id, at its priority", async () => {
    mockWeeks.claimEndedWeeks.mockResolvedValue([claimFor('2026-11-30', BUNDLE, 1)])
    expect(await publishPushDigest(MONDAY_RUN)).toEqual(['2026-W49'])
    expect(mockDays.takePushSlot).toHaveBeenCalledWith(MONDAY_RUN, { exempt: false, kind: 'digest' })
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ sequenceId: 'actually-relevant-week-2026-W49', priority: 1 }))
  })

  it('after a missed Monday publishes each ended week, oldest first, each taking a slot', async () => {
    mockWeeks.claimEndedWeeks.mockResolvedValue([claimFor('2026-11-23'), claimFor('2026-11-30')])
    expect(await publishPushDigest(MONDAY_RUN)).toEqual(['2026-W48', '2026-W49'])
    expect(mockDays.takePushSlot).toHaveBeenCalledTimes(2)
    expect(mockPublish.mock.calls.map(([push]) => (push as { title: string }).title)).toEqual([
      'Notices of the week of 2026-11-23',
      'Notices of the week of 2026-11-30',
    ])
  })

  it('sends nothing for a week the catalog cannot name, and keeps its claim', async () => {
    mockWeeks.claimEndedWeeks.mockResolvedValue([claimFor('2026-11-30', { retired_kind: { '': 4 } })])
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])
    expect(mockDays.takePushSlot).not.toHaveBeenCalled()
    expect(mockWeeks.releaseDigest).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  it('keeps the claim of a failed publish and records the failure for the settings page', async () => {
    mockWeeks.claimEndedWeeks.mockResolvedValue([claimFor('2026-11-30')])
    mockPublish.mockResolvedValue({ ok: false, reason: 'HTTP 500' })
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])
    expect(mockWeeks.releaseDigest).not.toHaveBeenCalled()
    expect(mockDays.recordPushFailure).toHaveBeenCalledWith('HTTP 500', MONDAY_RUN)
  })

  it('gives the claim back when the cap turns it away, and sends the pause once', async () => {
    mockWeeks.claimEndedWeeks.mockResolvedValue([claimFor('2026-11-23'), claimFor('2026-11-30')])
    mockDays.takePushSlot.mockResolvedValue(false)
    mockDays.claimPushPause.mockResolvedValueOnce(true)
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])

    expect(mockWeeks.releaseDigest.mock.calls).toEqual([[claimFor('2026-11-23')], [claimFor('2026-11-30')]])
    expect(mockPublish).toHaveBeenCalledOnce()
    expect(mockPublish).toHaveBeenCalledWith(expect.objectContaining({ title: 'Push paused until tomorrow (UTC)' }))
  })

  it('lets a database error through, for the job run to fail on', async () => {
    mockWeeks.claimEndedWeeks.mockRejectedValue(new Error('db down'))
    await expect(publishPushDigest(MONDAY_RUN)).rejects.toThrow('db down')
  })
})
