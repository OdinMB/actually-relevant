import { describe, it, expect, vi, beforeEach } from 'vitest'
import { samplePodcast } from '../test/helpers.js'

const mockPrisma = vi.hoisted(() => ({
  $executeRaw: vi.fn(),
  podcast: { findUnique: vi.fn() },
  adminNotice: { findUnique: vi.fn() },
}))
const mockNotify = vi.hoisted(() => ({ notify: vi.fn() }))
const mockPoolSize = vi.hoisted(() => vi.fn())

vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('../lib/notify.js', () => mockNotify)
vi.mock('./podcastScript.js', async importOriginal => ({ ...(await importOriginal<typeof import('./podcastScript.js')>()), episodePoolSize: mockPoolSize }))

const { alertMissedWeek, missedWeekReason } = await import('./podcastMissedWeek.js')
const { config } = await import('../config.js')

// Saturday 07:00 in Berlin (CEST): the publish slot, ISO week 2026-W42.
const SATURDAY = new Date('2026-10-17T05:00:00Z')
const HOUR = 60 * 60 * 1000

const weekly = (overrides: Record<string, unknown> = {}) => samplePodcast({ weekKey: '2026-W42', mode: 'automated', ...overrides })
const readyEpisode = (overrides: Record<string, unknown> = {}) =>
  weekly({
    stage: 'ready',
    audioUrl: 'https://audio.example/e.mp3',
    audioBytes: 5_000_000,
    readyAt: new Date(SATURDAY.getTime() - (config.podcast.autoPublishMinAgeHours + 1) * HOUR),
    ...overrides,
  })

describe('missedWeekReason', () => {
  it('says none was generated when the week has no episode, or one nobody started', () => {
    expect(missedWeekReason(null, SATURDAY)).toMatch(/no episode was generated/)
    expect(missedWeekReason(weekly({ mode: null }), SATURDAY)).toMatch(/no episode was generated/)
  })

  it('gives the block reason of a blocked episode', () => {
    expect(missedWeekReason(weekly({ stage: 'selected', blockedAt: SATURDAY, blockedReason: 'TTS credit too low' }), SATURDAY)).toMatch(
      /blocked: TTS credit too low/,
    )
  })

  it('names an interactive episode that waits for a person, at the step the page shows', () => {
    const reason = missedWeekReason(weekly({ mode: 'interactive', stage: 'selected' }), SATURDAY)
    expect(reason).toMatch(/interactive/)
    expect(reason).toMatch(/Script step/)
  })

  it('names an unfinished automated episode at its step, with its last error', () => {
    const reason = missedWeekReason(weekly({ stage: 'scripted', lastError: 'ElevenLabs 503' }), SATURDAY)
    expect(reason).toMatch(/Audio step/)
    expect(reason).toMatch(/ElevenLabs 503/)
  })

  it('says a dry-run episode is never published', () => {
    expect(missedWeekReason(readyEpisode({ dryRun: true }), SATURDAY)).toMatch(/dry run/)
  })

  it('says a ready episode has not been ready long enough', () => {
    const fresh = readyEpisode({ readyAt: new Date(SATURDAY.getTime() - HOUR) })
    expect(missedWeekReason(fresh, SATURDAY)).toMatch(new RegExp(`${config.podcast.autoPublishMinAgeHours} hours`))
  })

  it('says why a ready episode is refused, such as missing audio', () => {
    expect(missedWeekReason(readyEpisode({ audioUrl: null }), SATURDAY)).toMatch(/no uploaded audio/)
  })

  it('says a taken-down episode is never republished by the job', () => {
    expect(missedWeekReason(readyEpisode({ publishedAt: new Date('2026-10-16'), unpublishedAt: new Date('2026-10-16T20:00:00Z') }), SATURDAY)).toMatch(
      /unpublished/,
    )
  })

  it("is null when the week's episode is already listed: nothing was missed", () => {
    expect(missedWeekReason(readyEpisode({ status: 'published', publishedAt: SATURDAY }), SATURDAY)).toBeNull()
  })
})

describe('alertMissedWeek', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.$executeRaw.mockResolvedValue(1)
  })

  it('claims the ISO week and sends one notice with the reason', async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    await alertMissedWeek(SATURDAY, 'full')
    expect(mockPrisma.podcast.findUnique).toHaveBeenCalledWith({ where: { edition_weekKey: { edition: 'full', weekKey: '2026-W42' } } })
    expect(mockPrisma.$executeRaw.mock.calls[0].slice(1)).toEqual(expect.arrayContaining(['full', '2026-W42']))
    expect(mockNotify.notify).toHaveBeenCalledOnce()
    expect(mockNotify.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'podcast',
        severity: 'warning',
        title: 'No podcast episode ready to publish this Saturday',
        link: '/admin/podcasts',
        message: expect.stringMatching(/no episode was generated/),
      }),
    )
    expect(mockPoolSize).not.toHaveBeenCalled()
  })

  it('sends nothing when the week was already claimed (a retry or a boot catch-up the same week)', async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    mockPrisma.$executeRaw.mockResolvedValueOnce(0)
    await alertMissedWeek(SATURDAY, 'full')
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it('neither claims the week nor sends anything when the episode is already listed', async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(readyEpisode({ status: 'published', publishedAt: SATURDAY }))
    await alertMissedWeek(SATURDAY, 'full')
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })
})

describe('alertMissedWeek for Actually Uplifting', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockPrisma.$executeRaw.mockResolvedValue(1)
  })

  it("stays silent, without recounting, when Friday's run already recorded the short week", async () => {
    // Friday's last slot counted 2 and recorded the notice; stories published since would now count 4
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    mockPrisma.adminNotice.findUnique.mockResolvedValueOnce({ id: 'notice-1' })
    mockPoolSize.mockResolvedValue(4)
    await alertMissedWeek(SATURDAY, 'uplifting')
    expect(mockPrisma.adminNotice.findUnique).toHaveBeenCalledWith({ where: { dedupeKey: 'podcast-uplifting-no-stories:2026-W42' }, select: { id: true } })
    expect(mockPoolSize).not.toHaveBeenCalled()
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockNotify.notify).not.toHaveBeenCalled()
  })

  it("records the short week's info notice instead, with no claim, when Friday's pool was short", async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    mockPrisma.adminNotice.findUnique.mockResolvedValueOnce(null)
    mockPoolSize.mockResolvedValueOnce(2)
    await alertMissedWeek(SATURDAY, 'uplifting')
    // The pool as Friday's last run could have read it: this week's Friday at the window's end
    expect(mockPoolSize).toHaveBeenCalledWith(new Date(`2026-10-16T${String(config.podcast.generateWindowEndHourUtc).padStart(2, '0')}:00:00Z`), 'uplifting')
    expect(mockPrisma.$executeRaw).not.toHaveBeenCalled()
    expect(mockNotify.notify).toHaveBeenCalledOnce()
    expect(mockNotify.notify.mock.calls[0][0]).toMatchObject({ severity: 'info', dedupeKey: 'podcast-uplifting-no-stories:2026-W42' })
  })

  it("sends the show's own missed-week warning, claimed per show, when the week had enough stories", async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(null)
    mockPrisma.adminNotice.findUnique.mockResolvedValueOnce(null)
    mockPoolSize.mockResolvedValueOnce(6)
    await alertMissedWeek(SATURDAY, 'uplifting')
    expect(mockPrisma.$executeRaw.mock.calls[0].slice(1)).toEqual(expect.arrayContaining(['uplifting', '2026-W42']))
    expect(mockNotify.notify.mock.calls[0][0]).toMatchObject({
      severity: 'warning',
      title: `No ${config.podcast.uplifting.showTitle} episode ready to publish this Saturday`,
    })
  })

  it('warns about a blocked uplifting episode without counting the pool', async () => {
    mockPrisma.podcast.findUnique.mockResolvedValueOnce(weekly({ edition: 'uplifting', stage: 'selected', blockedAt: SATURDAY, blockedReason: 'cap reached' }))
    await alertMissedWeek(SATURDAY, 'uplifting')
    expect(mockPoolSize).not.toHaveBeenCalled()
    expect(mockNotify.notify.mock.calls[0][0]).toMatchObject({ severity: 'warning', message: expect.stringMatching(/blocked: cap reached/) })
  })
})
