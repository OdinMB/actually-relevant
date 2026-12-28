import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'fs'
import { fileURLToPath } from 'url'

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => mockLog }))

const mockPrisma = vi.hoisted(() => ({ story: { findMany: vi.fn() } }))
vi.mock('../lib/prisma.js', () => ({ default: mockPrisma }))

const { config } = await import('../config.js')
const { submitToIndexNow, announcePublishedStories, announcePage } = await import('./indexNow.js')

const fetchMock = vi.fn<typeof fetch>()

function sentBody(call = 0): { host: string; key: string; keyLocation: string; urlList: string[] } {
  const init = fetchMock.mock.calls[call]?.[1]
  if (!init) throw new Error(`no fetch call ${call}`)
  return JSON.parse(String(init.body)) as { host: string; key: string; keyLocation: string; urlList: string[] }
}

beforeEach(() => {
  vi.clearAllMocks()
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response('', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
  config.indexNow.enabled = true
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  config.indexNow.enabled = false
})

describe('the key file', () => {
  it('is served by the static site under the key, holding the key the server submits', () => {
    const keyFile = fileURLToPath(new URL(`../../../client/public/${config.indexNow.key}.txt`, import.meta.url))
    expect(readFileSync(keyFile, 'utf8').trim()).toBe(config.indexNow.key)
    // IndexNow accepts 8 to 128 characters of letters, digits and dashes
    expect(config.indexNow.key).toMatch(/^[a-zA-Z0-9-]{8,128}$/)
  })
})

describe('submitToIndexNow', () => {
  it("posts the URLs in one request with the site's host, the key and where the key file is", async () => {
    await submitToIndexNow([`${config.siteUrl}/stories/a`, `${config.siteUrl}/stories/b`])

    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0]?.[0]).toBe(config.indexNow.endpoint)
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(sentBody()).toEqual({
      host: new URL(config.siteUrl).hostname,
      key: config.indexNow.key,
      keyLocation: `${config.siteUrl}/${config.indexNow.key}.txt`,
      urlList: [`${config.siteUrl}/stories/a`, `${config.siteUrl}/stories/b`],
    })
  })

  it('submits nothing while switched off, and nothing for an empty list', async () => {
    await submitToIndexNow([])
    config.indexNow.enabled = false
    await submitToIndexNow([`${config.siteUrl}/stories/a`])
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('drops duplicate URLs and splits a long list at the per-request limit', async () => {
    const urls = Array.from({ length: config.indexNow.maxUrlsPerRequest + 2 }, (_, i) => `${config.siteUrl}/stories/s-${i}`)
    await submitToIndexNow([...urls, urls[0] ?? ''].filter(Boolean))

    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentBody(0).urlList).toHaveLength(config.indexNow.maxUrlsPerRequest)
    expect(sentBody(1).urlList).toHaveLength(2)
  })

  it('never throws: a refused submission or a network failure is logged as a warning', async () => {
    fetchMock.mockResolvedValueOnce(new Response('forbidden', { status: 403 }))
    await expect(submitToIndexNow([`${config.siteUrl}/stories/a`])).resolves.toBeUndefined()
    fetchMock.mockRejectedValueOnce(new Error('getaddrinfo ENOTFOUND api.indexnow.org'))
    await expect(submitToIndexNow([`${config.siteUrl}/stories/b`])).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalledTimes(2)
  })

  it('retries a rate-limited or failing engine, then gives up quietly', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation(async () => new Response('', { status: 429 }))
    const done = submitToIndexNow([`${config.siteUrl}/stories/a`])
    await vi.runAllTimersAsync()
    await expect(done).resolves.toBeUndefined()
    expect(fetchMock.mock.calls.length).toBeGreaterThan(1)
    expect(mockLog.warn).toHaveBeenCalledTimes(1)
  })
})

describe('announcePublishedStories', () => {
  it('submits the story pages of the stories that are published and have a slug', async () => {
    mockPrisma.story.findMany.mockResolvedValue([{ slug: 'one' }, { slug: 'two' }])
    await announcePublishedStories(['s1', 's2', 's3'])

    const where = mockPrisma.story.findMany.mock.calls[0]?.[0]?.where
    expect(where).toMatchObject({ id: { in: ['s1', 's2', 's3'] }, status: 'published', slug: { not: null } })
    expect(sentBody().urlList).toEqual([`${config.siteUrl}/stories/one`, `${config.siteUrl}/stories/two`])
  })

  it('reads nothing while switched off or when nothing was published', async () => {
    await announcePublishedStories([])
    config.indexNow.enabled = false
    await announcePublishedStories(['s1'])
    expect(mockPrisma.story.findMany).not.toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('never rejects, so a failed read can never fail the publish that called it', async () => {
    mockPrisma.story.findMany.mockRejectedValue(new Error('connection pool timeout'))
    await expect(announcePublishedStories(['s1'])).resolves.toBeUndefined()
    expect(mockLog.warn).toHaveBeenCalled()
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('announcePage', () => {
  it('submits the one page', async () => {
    await announcePage(`${config.siteUrl}/newsletter/week-52-2026`)
    expect(sentBody().urlList).toEqual([`${config.siteUrl}/newsletter/week-52-2026`])
  })
})
