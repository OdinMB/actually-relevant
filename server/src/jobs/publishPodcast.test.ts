import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPublish = vi.hoisted(() => ({ pickAutoPublishCandidate: vi.fn(), publishEpisode: vi.fn() }))
const mockGuards = vi.hoisted(() => ({ assertJobEnabled: vi.fn(), assertPodcastRunnable: vi.fn() }))
const mockNotify = vi.hoisted(() => ({ notify: vi.fn() }))

vi.mock('../services/podcastPublish.js', () => mockPublish)
vi.mock('../services/podcastGuards.js', async importOriginal => ({ ...(await importOriginal<typeof import('../services/podcastGuards.js')>()), ...mockGuards }))
vi.mock('../lib/notify.js', () => mockNotify)
const mockMissed = vi.hoisted(() => ({ alertMissedWeek: vi.fn() }))
vi.mock('../services/podcastMissedWeek.js', () => mockMissed)
// The real gate (Actually Uplifting is closed by default), wrapped so a test can open the show.
vi.mock('../services/podcastEdition.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../services/podcastEdition.js')>()
  return { ...actual, editionClosedReason: vi.fn(actual.editionClosedReason) }
})

const { runPublishPodcast, runPublishUpliftingPodcast, isPublishDay, PUBLISH_PODCAST_JOB } = await import('./publishPodcast.js')
const { PodcastBlockedError, PodcastStoppedError, PodcastRefusedError } = await import('../services/podcastGuards.js')
const { editionClosedReason, PUBLISH_UPLIFTING_PODCAST_JOB } = await import('../services/podcastEdition.js')
const { config } = await import('../config.js')

// Saturday 07:00 in Berlin (CEST, UTC+2): the cron slot.
const SATURDAY = new Date('2026-10-17T05:00:00Z')
const CANDIDATE = { id: 'pod-1', title: 'W42: Water', weekKey: '2026-W42' }

describe('isPublishDay', () => {
  it('is Saturday by the Berlin calendar in summer time (CEST), not by the UTC one', () => {
    expect(isPublishDay(new Date('2026-10-16T21:59:00Z'))).toBe(false) // Friday 23:59 CEST
    expect(isPublishDay(new Date('2026-10-16T22:00:00Z'))).toBe(true) // Saturday 00:00 CEST, still Friday in UTC
    expect(isPublishDay(new Date('2026-10-17T21:59:00Z'))).toBe(true) // Saturday 23:59 CEST
    expect(isPublishDay(new Date('2026-10-17T22:00:00Z'))).toBe(false) // Sunday 00:00 CEST, still Saturday in UTC
  })

  it('follows the switch to winter time (CET, UTC+1) on the last Sunday of October', () => {
    // 2026-10-24 is the Saturday before the switch (CEST); 2026-10-31 the first one after it (CET).
    expect(isPublishDay(new Date('2026-10-24T22:30:00Z'))).toBe(false) // Sunday 00:30 CEST
    expect(isPublishDay(new Date('2026-10-30T22:30:00Z'))).toBe(false) // Friday 23:30 CET
    expect(isPublishDay(new Date('2026-10-30T23:00:00Z'))).toBe(true) // Saturday 00:00 CET
    expect(isPublishDay(new Date('2026-10-31T22:59:00Z'))).toBe(true) // Saturday 23:59 CET
    expect(isPublishDay(new Date('2026-10-31T23:00:00Z'))).toBe(false) // Sunday 00:00 CET
  })

  it('follows the switch to summer time on the last Sunday of March', () => {
    // 2027-03-27 is the Saturday before the switch (CET); 2027-04-03 the first one after it (CEST).
    expect(isPublishDay(new Date('2027-03-26T23:00:00Z'))).toBe(true) // Saturday 00:00 CET
    expect(isPublishDay(new Date('2027-03-27T23:00:00Z'))).toBe(false) // Sunday 00:00 CET
    expect(isPublishDay(new Date('2027-04-02T22:00:00Z'))).toBe(true) // Saturday 00:00 CEST
  })
})

describe('runPublishPodcast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPublish.pickAutoPublishCandidate.mockResolvedValue(CANDIDATE)
    mockGuards.assertJobEnabled.mockResolvedValue(undefined)
  })

  it('publishes the candidate and sends a notice', async () => {
    await runPublishPodcast(SATURDAY)
    expect(mockPublish.pickAutoPublishCandidate).toHaveBeenCalledWith(SATURDAY, 'full')
    expect(mockPublish.publishEpisode).toHaveBeenCalledWith('pod-1', SATURDAY)
    expect(mockNotify.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'podcast',
        severity: 'info',
        title: 'Podcast episode published',
        link: '/admin/podcasts/pod-1',
        message: expect.stringContaining('W42: Water'),
      }),
    )
    expect(mockNotify.notify.mock.calls[0][0].message).toContain('on /podcast.')
  })

  it('does nothing on a day other than Saturday in Berlin, so a boot catch-up never publishes on another day', async () => {
    await expect(runPublishPodcast(new Date('2026-10-15T10:00:00Z'))).resolves.toBeUndefined() // Thursday
    await runPublishPodcast(new Date('2026-10-17T22:30:00Z')) // Saturday in UTC, Sunday 00:30 in Berlin
    await runPublishPodcast(new Date('2026-10-19T05:00:00Z')) // Monday, the old publish day
    expect(mockGuards.assertPodcastRunnable).not.toHaveBeenCalled()
    expect(mockPublish.pickAutoPublishCandidate).not.toHaveBeenCalled()
    expect(mockPublish.publishEpisode).not.toHaveBeenCalled()
  })

  it('runs on any hour of a Berlin Saturday, the late UTC Friday hours included', async () => {
    const earlySaturday = new Date('2026-10-16T22:30:00Z') // Saturday 00:30 CEST
    await runPublishPodcast(earlySaturday)
    expect(mockPublish.publishEpisode).toHaveBeenCalledWith('pod-1', earlySaturday)
  })

  it('publishes nothing without a candidate and sends the missed-week alert', async () => {
    mockPublish.pickAutoPublishCandidate.mockResolvedValueOnce(null)
    await runPublishPodcast(SATURDAY)
    expect(mockPublish.publishEpisode).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
    expect(mockMissed.alertMissedWeek).toHaveBeenCalledWith(SATURDAY, 'full')
  })

  it('sends no missed-week alert while the job is disabled, nor on another day', async () => {
    mockPublish.pickAutoPublishCandidate.mockResolvedValue(null)
    mockGuards.assertJobEnabled.mockRejectedValueOnce(new PodcastStoppedError(PUBLISH_PODCAST_JOB))
    await runPublishPodcast(SATURDAY)
    await runPublishPodcast(new Date('2026-10-15T10:00:00Z')) // Thursday
    expect(mockMissed.alertMissedWeek).not.toHaveBeenCalled()
  })

  it('re-checks its own job row right before publishing, after picking the candidate', async () => {
    await runPublishPodcast(SATURDAY)
    expect(mockGuards.assertJobEnabled).toHaveBeenCalledWith(PUBLISH_PODCAST_JOB)
    expect(mockGuards.assertJobEnabled.mock.invocationCallOrder[0]).toBeGreaterThan(mockPublish.pickAutoPublishCandidate.mock.invocationCallOrder[0])
    expect(mockGuards.assertJobEnabled.mock.invocationCallOrder[0]).toBeLessThan(mockPublish.publishEpisode.mock.invocationCallOrder[0])
  })

  it('does not publish when its row was disabled during the run, and does not fail', async () => {
    mockGuards.assertJobEnabled.mockRejectedValueOnce(new PodcastStoppedError(PUBLISH_PODCAST_JOB))
    await expect(runPublishPodcast(SATURDAY)).resolves.toBeUndefined()
    expect(mockPublish.publishEpisode).not.toHaveBeenCalled()
  })

  it('fails (so the scheduler alerts) when the configuration is incomplete, before looking for a candidate', async () => {
    mockGuards.assertPodcastRunnable.mockImplementationOnce(() => {
      throw new PodcastBlockedError('podcast configuration missing: BUNNY_STORAGE_ZONE')
    })
    await expect(runPublishPodcast(SATURDAY)).rejects.toThrow(/BUNNY_STORAGE_ZONE/)
    expect(mockPublish.pickAutoPublishCandidate).not.toHaveBeenCalled()
  })

  it('fails when publishing is refused, so the owner learns the episode was not published', async () => {
    mockPublish.publishEpisode.mockRejectedValueOnce(new PodcastRefusedError('the edited AI line awaits confirmation'))
    await expect(runPublishPodcast(SATURDAY)).rejects.toBeInstanceOf(PodcastRefusedError)
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })
})

describe('runPublishUpliftingPodcast', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPublish.pickAutoPublishCandidate.mockResolvedValue({ ...CANDIDATE, id: 'pod-u', title: 'W42: Good news' })
    mockGuards.assertJobEnabled.mockResolvedValue(undefined)
  })

  it('is a quiet no-op while Actually Uplifting is closed: it neither publishes nor alerts nor fails', async () => {
    await expect(runPublishUpliftingPodcast(SATURDAY)).resolves.toBeUndefined()
    expect(mockGuards.assertPodcastRunnable).not.toHaveBeenCalled()
    expect(mockPublish.pickAutoPublishCandidate).not.toHaveBeenCalled()
    expect(mockMissed.alertMissedWeek).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it("once open, picks the show's own candidate, re-reads its own job row and names the show", async () => {
    vi.mocked(editionClosedReason).mockReturnValueOnce(null)
    await runPublishUpliftingPodcast(SATURDAY)
    expect(mockPublish.pickAutoPublishCandidate).toHaveBeenCalledWith(SATURDAY, 'uplifting')
    expect(mockGuards.assertJobEnabled).toHaveBeenCalledWith(PUBLISH_UPLIFTING_PODCAST_JOB)
    expect(mockPublish.publishEpisode).toHaveBeenCalledWith('pod-u', SATURDAY)
    const [{ title, message }] = mockNotify.notify.mock.calls[0]
    expect(title).toBe(`${config.podcast.uplifting.showTitle} episode published`)
    expect(message).toContain('on /podcast/uplifting.')
  })

  it("sends the show's missed-week alert when it has no candidate", async () => {
    vi.mocked(editionClosedReason).mockReturnValueOnce(null)
    mockPublish.pickAutoPublishCandidate.mockResolvedValueOnce(null)
    await runPublishUpliftingPodcast(SATURDAY)
    expect(mockMissed.alertMissedWeek).toHaveBeenCalledWith(SATURDAY, 'uplifting')
  })
})
