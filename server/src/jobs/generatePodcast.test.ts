import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockWeekly = vi.hoisted(() => ({ runWeeklyEpisode: vi.fn() }))
const mockNotify = vi.hoisted(() => ({ notify: vi.fn() }))
const mockPrisma = vi.hoisted(() => ({
  podcast: { findUnique: vi.fn() },
  $executeRaw: vi.fn(),
}))

vi.mock('../services/podcastWeekly.js', () => mockWeekly)
vi.mock('../lib/notify.js', () => mockNotify)
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
// The real gate (Actually Uplifting is closed by default), wrapped so a test can open the show.
vi.mock('../services/podcastEdition.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/podcastEdition.js')>()
  return { ...actual, editionClosedReason: vi.fn(actual.editionClosedReason) }
})

// The window rule itself is tested in podcastWeekSlot.test.ts; the real one runs here.
const { runGeneratePodcast, runGenerateUpliftingPodcast } = await import('./generatePodcast.js')
const { editionClosedReason } = await import('../services/podcastEdition.js')
const { config } = await import('../config.js')

// 2026-10-16 is a Friday.
const FRIDAY_0600 = new Date('2026-10-16T06:00:00Z')
const FRIDAY_1400 = new Date('2026-10-16T14:00:00Z')
const FRIDAY_1800 = new Date('2026-10-16T18:00:00Z')

function waiting(overrides: Record<string, unknown> = {}) {
  return { outcome: 'skipped', podcastId: 'pod-1', reason: 'interactive: the owner is reviewing it', waitingForPerson: true, ...overrides }
}

function episode(overrides: Record<string, unknown> = {}) {
  return { id: 'pod-1', title: 'W42: Water', stage: 'scripted', blockedReason: null, lastError: null, leaseUntil: null, edition: 'full', ...overrides }
}

describe('runGeneratePodcast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWeekly.runWeeklyEpisode.mockResolvedValue({ outcome: 'done', podcastId: 'pod-1' })
    mockPrisma.podcast.findUnique.mockResolvedValue(episode())
    mockPrisma.$executeRaw.mockResolvedValue(1)
  })

  it('does nothing outside the Friday window', async () => {
    await runGeneratePodcast(new Date('2026-10-14T10:00:00Z'))
    await runGeneratePodcast(new Date('2026-10-17T06:00:00Z'))
    await runGeneratePodcast(new Date('2026-10-16T20:00:00Z'))
    expect(mockWeekly.runWeeklyEpisode).not.toHaveBeenCalled()
  })

  it("runs the week's episode on the cron trigger inside the window", async () => {
    await runGeneratePodcast(FRIDAY_0600)
    expect(mockWeekly.runWeeklyEpisode).toHaveBeenCalledWith({ trigger: 'cron', now: FRIDAY_0600, edition: 'full' })
  })

  it('throws on a block, so the scheduler alerts once', async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce({ outcome: 'blocked', podcastId: 'pod-1', reason: 'monthly TTS cap reached' })
    await expect(runGeneratePodcast(FRIDAY_0600)).rejects.toThrow(/monthly TTS cap reached/)
  })

  it('tries a failed episode again in the same run, after a pause, until it is ready or blocked', async () => {
    vi.useFakeTimers()
    try {
      mockWeekly.runWeeklyEpisode
        .mockResolvedValueOnce({ outcome: 'retry-later', podcastId: 'pod-1', reason: 'timeout' })
        .mockResolvedValueOnce({ outcome: 'retry-later', podcastId: 'pod-1', reason: 'timeout' })
      const run = runGeneratePodcast(FRIDAY_0600)
      await vi.advanceTimersByTimeAsync(config.podcast.retryDelayMs - 1)
      expect(mockWeekly.runWeeklyEpisode).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(config.podcast.retryDelayMs * 2)
      await expect(run).resolves.toBeUndefined()
      expect(mockWeekly.runWeeklyEpisode).toHaveBeenCalledTimes(3)

      mockWeekly.runWeeklyEpisode.mockClear()
      mockWeekly.runWeeklyEpisode
        .mockResolvedValueOnce({ outcome: 'retry-later', podcastId: 'pod-1', reason: 'timeout' })
        .mockResolvedValueOnce({ outcome: 'blocked', podcastId: 'pod-1', reason: 'failed 3 times' })
      const blocked = expect(runGeneratePodcast(FRIDAY_0600)).rejects.toThrow(/failed 3 times/)
      await vi.advanceTimersByTimeAsync(config.podcast.retryDelayMs)
      await blocked
    } finally {
      vi.useRealTimers()
    }
  })

  it('returns quietly when stopped or skipping a blocked episode', async () => {
    for (const outcome of ['stopped', 'skipped']) {
      mockWeekly.runWeeklyEpisode.mockResolvedValueOnce({ outcome, podcastId: 'pod-1', reason: 'blocked' })
      await expect(runGeneratePodcast(FRIDAY_1800)).resolves.toBeUndefined()
    }
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it('skips a still-blocked episode on a later slot without throwing: its notice was recorded once', async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce({ outcome: 'skipped', podcastId: 'pod-1', reason: 'blocked' })
    await expect(runGeneratePodcast(FRIDAY_1400)).resolves.toBeUndefined()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it("does not remind before Friday's scheduled run about an episode waiting for its person", async () => {
    for (const now of [new Date('2026-10-16T00:30:00Z'), new Date('2026-10-16T01:59:00Z')]) {
      mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting())
      await runGeneratePodcast(now)
    }
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it('reminds once from the Friday run on, naming the episode, its stage and the admin link', async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting())
    await runGeneratePodcast(FRIDAY_1800)
    expect(mockPrisma.$executeRaw).toHaveBeenCalledTimes(1)
    const [{ title, message, source, link }] = mockNotify.notify.mock.calls[0]
    expect(title).toBe('Podcast episode waiting for you')
    expect({ source, link }).toEqual({ source: 'podcast', link: '/admin/podcasts/pod-1' })
    expect(message).toContain('W42: Water')
    expect(message).toContain('scripted')
  })

  it('sends no second reminder once the claim was taken by an earlier run or process', async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting())
    mockPrisma.$executeRaw.mockResolvedValueOnce(0)
    await runGeneratePodcast(new Date('2026-10-16T19:00:00Z'))
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it("does not remind while a person's run is in progress", async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting())
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(episode({ leaseUntil: new Date(FRIDAY_1800.getTime() + 60_000) }))
    await runGeneratePodcast(FRIDAY_1800)
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it('names a block in the reminder', async () => {
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting())
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(episode({ blockedReason: 'dialogue invalid' }))
    await runGeneratePodcast(FRIDAY_1800)
    expect(mockNotify.notify.mock.calls[0][0].message).toContain('dialogue invalid')
  })
})

describe('runGenerateUpliftingPodcast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockWeekly.runWeeklyEpisode.mockResolvedValue({ outcome: 'done', podcastId: 'pod-u' })
    mockPrisma.podcast.findUnique.mockResolvedValue(episode({ id: 'pod-u', edition: 'uplifting' }))
    mockPrisma.$executeRaw.mockResolvedValue(1)
  })

  it('is a quiet no-op while Actually Uplifting is closed: no run, no throw, no notice', async () => {
    await expect(runGenerateUpliftingPodcast(FRIDAY_1800)).resolves.toBeUndefined()
    expect(mockWeekly.runWeeklyEpisode).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it("runs the show's own week episode once open, and reminds under the show's name", async () => {
    vi.mocked(editionClosedReason).mockReturnValueOnce(null)
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce(waiting({ podcastId: 'pod-u' }))
    await runGenerateUpliftingPodcast(FRIDAY_1800)
    expect(mockWeekly.runWeeklyEpisode).toHaveBeenCalledWith({ trigger: 'cron', now: FRIDAY_1800, edition: 'uplifting' })
    expect(mockNotify.notify.mock.calls[0][0]).toMatchObject({
      title: `${config.podcast.uplifting.showTitle} episode waiting for you`,
      link: '/admin/podcasts/pod-u',
    })
  })

  it('sends no reminder for a short week, which has no row', async () => {
    vi.mocked(editionClosedReason).mockReturnValueOnce(null)
    mockWeekly.runWeeklyEpisode.mockResolvedValueOnce({ outcome: 'skipped', podcastId: null, reason: 'short week', waitingForPerson: false })
    await runGenerateUpliftingPodcast(FRIDAY_1800)
    expect(mockWeekly.runWeeklyEpisode).toHaveBeenCalledOnce()
    expect(mockPrisma.podcast.findUnique).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })
})
