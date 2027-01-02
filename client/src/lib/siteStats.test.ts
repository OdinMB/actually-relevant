import { describe, expect, it, vi } from 'vitest'
import { reportedPath, statsFor } from './analytics'
import { createSiteStats } from './siteStats'

interface Sent {
  url: URL
  init: RequestInit
}

function fakeWindow(href: string, { referrer = '', dnt = null as string | null, webdriver = false, fail = false } = {}) {
  const sent: Sent[] = []
  const listeners: Record<string, () => void> = {}
  const win = {
    location: new URL(href),
    document: { referrer, title: 'A private title' },
    navigator: { doNotTrack: dnt, webdriver },
    history: {
      pushState(_state: unknown, _unused: string, url: string) {
        win.location = new URL(url, win.location.href)
      },
    },
    addEventListener(name: string, listener: () => void) {
      listeners[name] = listener
    },
    fetch(url: string, init: RequestInit) {
      sent.push({ url: new URL(url), init })
      return fail ? Promise.reject(new Error('blocked')) : Promise.resolve({})
    },
  }
  const go = (url: string) => win.history.pushState(null, '', url)
  return { win: win as unknown as Window & typeof globalThis, sent, go, back: (url: string) => ((win.location = new URL(url)), listeners.popstate?.()) }
}

const profile = { siteUrl: 'https://example.org', analytics: { pirschCode: 'public-code' } }
const reported = (request: Sent | undefined) => request?.url.searchParams.get('url')
const bodyOf = (request: Sent | undefined) => JSON.parse(String(request?.init.body)) as Record<string, unknown>

describe('page views', () => {
  it('reports the page to Pirsch under the site code, without title or screen size', () => {
    const { win, sent } = fakeWindow('https://example.org/about')
    statsFor(profile, win).start()
    expect(sent).toHaveLength(1)
    expect(sent[0]!.url.origin + sent[0]!.url.pathname).toBe('https://api.pirsch.io/hit')
    expect(sent[0]!.url.searchParams.get('code')).toBe('public-code')
    expect(reported(sent[0])).toBe('https://example.org/about')
    for (const name of ['t', 'w', 'h']) expect(sent[0]!.url.searchParams.get(name)).toBe('')
    expect(sent[0]!.init.credentials).toBe('omit')
  })

  it.each([
    ['/subscribed?token=abc&email=jane%40example.com', 'https://example.org/subscribed'],
    ['/newsletter-edition?c=contact-id&to=uplifting', 'https://example.org/newsletter-edition'],
    ['/search?q=my%20diagnosis', 'https://example.org/search'],
    ['/stories/a-story?utm_source=bluesky&x=1#caveats', 'https://example.org/stories/a-story?utm_source=bluesky'],
  ])('sends campaign parameters and nothing else of the query or fragment: %s', (path, expected) => {
    const { win, sent } = fakeWindow(`https://example.org${path}`)
    statsFor(profile, win).start()
    expect(reported(sent[0])).toBe(expected)
  })

  it('sends another site as referrer without its query, and its own pages not at all', () => {
    const other = fakeWindow('https://example.org/', { referrer: 'https://other.example/post?user=7#x' })
    statsFor(profile, other.win).start()
    expect(other.sent[0]!.url.searchParams.get('ref')).toBe('https://other.example/post')

    const own = fakeWindow('https://example.org/', { referrer: 'https://example.org/stories/a' })
    statsFor(profile, own.win).start()
    expect(own.sent[0]!.url.searchParams.get('ref')).toBe('')
  })

  it('counts in-app navigation once per path, back and forward included', () => {
    const { win, sent, go, back } = fakeWindow('https://example.org/')
    const stats = statsFor(profile, win)
    stats.start()
    stats.start()
    go('/about')
    go('/about#team')
    go('/about?mix=50')
    back('https://example.org/')
    expect(sent.map(reported)).toEqual(['https://example.org/', 'https://example.org/about', 'https://example.org/'])
  })

  it('counts neither the admin nor the embed other sites show, and no event from them', () => {
    for (const path of ['/admin', '/admin/stories/story-1', '/Admin/login', '/embed', '/embed/']) {
      const { win, sent } = fakeWindow(`https://example.org${path}`)
      const stats = statsFor(profile, win)
      stats.start()
      stats.event('Support click')
      expect(sent, path).toHaveLength(0)
    }
  })

  it('counts a page under one path, with or without a trailing slash', () => {
    expect(reportedPath('/')).toBe('/')
    expect(reportedPath('/about/')).toBe('/about')
    expect(reportedPath('/embed-widget')).toBe('/embed-widget')
  })
})

describe('who is not counted', () => {
  it.each([
    ['Do Not Track', 'https://example.org/', { dnt: '1' }],
    ['a local build', 'http://localhost:5173/', {}],
    ['another host', 'https://preview.example.org/', {}],
    ['an automated browser (the prerender)', 'https://example.org/', { webdriver: true }],
  ])('%s', (_, href, options) => {
    const { win, sent, go } = fakeWindow(href, options)
    const stats = statsFor(profile, win)
    stats.start()
    stats.event('Newsletter sign-up')
    go('/next')
    expect(sent).toHaveLength(0)
  })

  it('anyone, on a site whose profile names no Pirsch code', () => {
    for (const analytics of [undefined, { pirschCode: null }]) {
      const { win, sent } = fakeWindow('https://example.org/')
      const stats = statsFor({ siteUrl: 'https://example.org', analytics }, win)
      stats.start()
      stats.event('Newsletter sign-up')
      expect(sent).toHaveLength(0)
    }
  })
})

describe('events', () => {
  it('sends the name, its details as text and the page, without a title', () => {
    const { win, sent } = fakeWindow('https://example.org/about?q=secret')
    statsFor(profile, win).event('Support click', { place: 'about', step: 2 })
    expect(sent[0]!.url.href).toBe('https://api.pirsch.io/event')
    expect(sent[0]!.init.method).toBe('POST')
    expect(bodyOf(sent[0])).toMatchObject({
      identification_code: 'public-code',
      event_name: 'Support click',
      event_meta: { place: 'about', step: '2' },
      url: 'https://example.org/about',
      title: '',
    })
  })

  it('never throws on the page when the request is blocked', async () => {
    const { win } = fakeWindow('https://example.org/', { fail: true })
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    statsFor(profile, win).start()
    statsFor(profile, win).event('Support click')
    await new Promise(resolve => setTimeout(resolve, 0))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
  })
})

it('sends nothing rather than the raw path when the path function fails', () => {
  const { win, sent } = fakeWindow('https://example.org/x')
  const stats = createSiteStats(
    {
      code: 'c',
      hostname: 'example.org',
      reportedPath: () => {
        throw new Error('bug')
      },
    },
    win,
  )
  expect(() => stats.start()).not.toThrow()
  expect(sent).toHaveLength(0)
})
