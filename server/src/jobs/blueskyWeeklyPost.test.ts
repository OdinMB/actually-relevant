import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockPost = vi.hoisted(() => vi.fn())
vi.mock('../services/blueskyWeekly.js', () => ({ postWeeklyItems: mockPost }))
const mockReport = vi.hoisted(() => vi.fn())
vi.mock('../lib/runUsage.js', async importOriginal => ({ ...(await importOriginal<typeof import('../lib/runUsage.js')>()), reportRunResult: mockReport }))

const { runBlueskyWeeklyPost } = await import('./blueskyWeeklyPost.js')

const outcome = (fields: object) => ({ posted: 0, failed: [], unrecorded: [], skipped: null, ...fields })

beforeEach(() => vi.clearAllMocks())

describe('runBlueskyWeeklyPost', () => {
  it('fails when every post it tried failed, so the job-failure notice fires', async () => {
    mockPost.mockResolvedValue(outcome({ failed: ['newsletter week-52-2026: rate limited'] }))
    await expect(runBlueskyWeeklyPost()).rejects.toThrow('rate limited')
  })

  it('succeeds when at least one post went out, saying how many failed', async () => {
    mockPost.mockResolvedValue(outcome({ posted: 1, failed: ['podcast p1: rate limited'] }))
    await runBlueskyWeeklyPost()
    expect(mockReport).toHaveBeenCalledWith('Posted 1 item, 1 failed')
  })

  it('names the posts that went out without a record', async () => {
    mockPost.mockResolvedValue(outcome({ posted: 2, unrecorded: ['podcast p1: at://x/post/1 (cid c)'] }))
    await runBlueskyWeeklyPost()
    expect(mockReport).toHaveBeenCalledWith('Posted 2 items, 1 not recorded (podcast p1: at://x/post/1 (cid c))')
  })

  it('reads as idle with nothing to post', async () => {
    mockPost.mockResolvedValue(outcome({}))
    await runBlueskyWeeklyPost()
    expect(mockReport).toHaveBeenCalledWith('Nothing new to post')
  })

  it('says why it posted nothing when a switch held it back', async () => {
    mockPost.mockResolvedValue(outcome({ skipped: 'BLUESKY_AUTO_POST_ENABLED is off' }))
    await runBlueskyWeeklyPost()
    expect(mockReport).toHaveBeenCalledWith('Nothing posted: BLUESKY_AUTO_POST_ENABLED is off')
  })
})
