import { readFileSync } from 'fs'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { config } from '../config.js'
import { clearPublicCaches } from '../lib/publicCaches.js'
import { _resetLinkPreviewCaches, renderPreviewPage, type LinkPreview } from './linkPreview.js'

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
