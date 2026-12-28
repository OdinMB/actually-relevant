import { readFileSync } from 'fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const log = vi.hoisted(() => ({ warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() }))
vi.mock('../lib/logger.js', () => ({ createLogger: () => log }))

const { config } = await import('../config.js')
const { clearPublicCaches } = await import('../lib/publicCaches.js')
const { _resetLinkPreviewCaches, getShell, renderPreviewPage } = await import('./linkPreview.js')
type LinkPreview = import('./linkPreview.js').LinkPreview

const shellOf = (body: string) =>
  `<!DOCTYPE html><html><head>\n  <title>Home</title>\n  <meta data-rh="true" name="description" content="home" />\n</head><body><div id="root">${body}</div></body></html>`

const PREVIEW: LinkPreview = {
  documentTitle: 'A story | Actually Relevant',
  title: 'A story',
  description: 'What happened.',
  url: 'https://actuallyrelevant.news/stories/a-story',
  type: 'article',
  image: { url: 'https://actuallyrelevant.news/og.png', width: 1200, height: 630 },
}

const fetchMock = vi.fn()

beforeEach(() => {
  _resetLinkPreviewCaches()
  fetchMock.mockReset()
  vi.clearAllMocks()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('the shell', () => {
  it('is the file the client build writes as its unprerendered app shell, never the prerendered homepage', () => {
    // The prerenderer writes the entry as built, before the homepage is rendered into it, as index<fallback>.html
    const viteConfig = readFileSync(new URL('../../../client/vite.config.ts', import.meta.url), 'utf8')
    const suffix = /\bfallback:\s*'([^']+)'/.exec(viteConfig)?.[1]
    expect(suffix, 'client/vite.config.ts no longer writes the unprerendered shell (the prerender plugin\'s "fallback")').toBeDefined()
    expect(new URL(config.storyPreview.shellUrl).pathname).toBe(`/index${suffix}.html`)
  })

  const shellWarnings = () => log.warn.mock.calls.filter(([, message]) => typeof message === 'string' && message.includes('not the empty app shell'))

  it('warns, and still serves it, when the fetched shell carries a page: content in its root or the homepage preload', async () => {
    const withPreload = shellOf('').replace('</head>', '<link rel="preload" href="https://api.example/api/homepage" as="fetch" crossorigin />\n</head>')
    for (const shell of [shellOf('<main>Homepage</main>'), withPreload]) {
      _resetLinkPreviewCaches()
      log.warn.mockClear()
      fetchMock.mockResolvedValueOnce(new Response(shell, { status: 200 }))
      expect(await getShell()).toBe(shell)
      expect(shellWarnings()).toHaveLength(1)
      expect(shellWarnings()[0]?.[0]).toMatchObject({ url: config.storyPreview.shellUrl })
    }
  })

  it('stays quiet for the empty app shell, and warns once per shell, not on each revalidation', async () => {
    fetchMock.mockResolvedValueOnce(new Response(shellOf(''), { status: 200, headers: { etag: '"empty"' } }))
    await getShell()
    expect(shellWarnings()).toEqual([])

    _resetLinkPreviewCaches()
    fetchMock.mockResolvedValueOnce(new Response(shellOf('<main>Homepage</main>'), { status: 200, headers: { etag: '"home"' } }))
    await getShell()
    clearPublicCaches(['client-shell'])
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 304 }))
    await getShell()
    clearPublicCaches(['client-shell'])
    fetchMock.mockResolvedValueOnce(new Response(shellOf('<main>Homepage</main>'), { status: 200, headers: { etag: '"home2"' } }))
    await getShell()
    expect(shellWarnings()).toHaveLength(1)
  })
})

describe('renderPreviewPage', () => {
  it("keeps a page's tags, not the page: a new shell is served with them without reading the page again", async () => {
    fetchMock.mockResolvedValueOnce(new Response(shellOf('v1'), { status: 200, headers: { etag: '"v1"' } }))
    const find = vi.fn(async () => PREVIEW)
    const target = { key: '/stories/a-story', find }

    const first = await renderPreviewPage(target)
    expect(first).toContain('<div id="root">v1</div>')
    expect(first).toContain('<title>A story | Actually Relevant</title>')
    expect(first).not.toContain('<title>Home</title>')
    expect(first).not.toContain('content="home"')

    clearPublicCaches(['client-shell'])
    fetchMock.mockResolvedValueOnce(new Response(shellOf('v2'), { status: 200, headers: { etag: '"v2"' } }))
    const second = await renderPreviewPage(target)
    expect(second).toContain('<div id="root">v2</div>')
    expect(second).toContain('<title>A story | Actually Relevant</title>')
    expect(find).toHaveBeenCalledTimes(1)
  })

  it('serves the unchanged shell for a page that does not exist, and remembers that', async () => {
    fetchMock.mockResolvedValueOnce(new Response(shellOf('v1'), { status: 200 }))
    const find = vi.fn(async () => null)
    const target = { key: '/stories/gone', find }

    expect(await renderPreviewPage(target)).toBe(shellOf('v1'))
    expect(await renderPreviewPage(target)).toBe(shellOf('v1'))
    expect(find).toHaveBeenCalledTimes(1)
  })
})
