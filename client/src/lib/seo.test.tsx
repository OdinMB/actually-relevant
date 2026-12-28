import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import type { ReactNode } from 'react'
import { render, waitFor, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { Helmet, HelmetProvider } from 'react-helmet-async'
import { canonicalUrl, DefaultSeo, SEO } from './seo'
import { MASTODON_PROFILE_URL } from '../config'
import { SITE_PROFILE } from '../siteProfile'
import { fillSiteHtml } from './siteHtml'

const PAGE_DESCRIPTION = 'A page-specific description.'
const STORY_AUTHOR = 'RelevanceAI by Actually Relevant'

/** The providers the app renders DefaultSeo inside, at the address `path`. */
function Providers({ path = '/', children }: { path?: string; children: ReactNode }) {
  return (
    <HelmetProvider>
      <MemoryRouter initialEntries={[path]}>{children}</MemoryRouter>
    </HelmetProvider>
  )
}

function canonicals(): (string | null)[] {
  return Array.from(document.head.querySelectorAll('link[rel="canonical"]')).map(el => el.getAttribute('href'))
}

/** Load the real index.html <head>, as the build fills it, so its fallback tags are what Helmet has to replace. */
function seedTemplateHead() {
  const html = fillSiteHtml(readFileSync(resolve(__dirname, '../../index.html'), 'utf8'), SITE_PROFILE)
  const head = new DOMParser().parseFromString(html, 'text/html').head
  head.querySelectorAll('script, link').forEach(el => el.remove())
  document.head.innerHTML = head.innerHTML
}

function contents(selector: string): (string | null)[] {
  return Array.from(document.head.querySelectorAll(selector)).map(el => el.getAttribute('content'))
}

/** Meta name/property keys present more than once in <head>. */
function duplicateMetaKeys(): string[] {
  const keys = Array.from(document.head.querySelectorAll('meta[name], meta[property]')).map(el => el.getAttribute('name') ?? el.getAttribute('property') ?? '')
  return [...new Set(keys.filter((key, i) => keys.indexOf(key) !== i))]
}

function PageWithOwnTags() {
  return (
    <Helmet>
      <title>Page title</title>
      <meta name="description" content={PAGE_DESCRIPTION} />
      <meta property="og:description" content={PAGE_DESCRIPTION} />
    </Helmet>
  )
}

describe('DefaultSeo with the index.html fallback tags', () => {
  beforeEach(seedTemplateHead)
  afterEach(cleanup)

  it('leaves exactly one description, the page’s own, when the page sets one', async () => {
    render(
      <Providers>
        <DefaultSeo />
        <PageWithOwnTags />
      </Providers>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    expect(contents('meta[property="og:description"]')).toEqual([PAGE_DESCRIPTION])
    expect(contents('meta[property="og:title"]')).toEqual([SEO.defaultTitle])
    expect(contents('meta[name="twitter:card"]')).toEqual([SEO.twitterCard])
    expect(contents('meta[property="og:image"]')).toEqual([SEO.ogImage])
    expect(duplicateMetaKeys()).toEqual([])
    expect(document.head.querySelectorAll('title')).toHaveLength(1)
    expect(document.title).toBe('Page title')
  })

  it('falls back to exactly one generic description when the page sets none', async () => {
    render(
      <Providers>
        <DefaultSeo />
        <Helmet>
          <title>Untitled page</title>
        </Helmet>
      </Providers>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([SEO.defaultDescription])
    })
    expect(contents('meta[property="og:description"]')).toEqual([SEO.defaultDescription])
  })

  // A profile without a Mastodon account has no fediverse:creator (the fork leak test checks that)
  it.runIf(MASTODON_PROFILE_URL !== null)('keeps one fediverse:creator tag naming the Mastodon account in MASTODON_PROFILE_URL', async () => {
    render(
      <Providers>
        <DefaultSeo />
        <PageWithOwnTags />
      </Providers>,
    )
    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    const profile = new URL(MASTODON_PROFILE_URL ?? '')
    const handle = `${profile.pathname.slice(1)}@${profile.host}`
    expect(handle).toMatch(/^@[^@/]+@[^@/]+$/)
    expect(contents('meta[name="fediverse:creator"]')).toEqual([handle])
  })

  it('has no article:author on a page that is not a story', async () => {
    render(
      <Providers>
        <DefaultSeo />
        <PageWithOwnTags />
      </Providers>,
    )
    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    expect(contents('meta[property="article:author"]')).toEqual([])
  })

  it('keeps the article:author a story page sets, once, and drops it when navigating to another page', async () => {
    const { rerender } = render(
      <Providers>
        <DefaultSeo />
        <Helmet>
          <meta property="article:author" content={STORY_AUTHOR} />
        </Helmet>
      </Providers>,
    )
    await waitFor(() => {
      expect(contents('meta[property="article:author"]')).toEqual([STORY_AUTHOR])
    })

    rerender(
      <Providers>
        <DefaultSeo />
        <PageWithOwnTags />
      </Providers>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    expect(contents('meta[property="article:author"]')).toEqual([])
  })

  it('restores the generic description when navigating away from a page that set its own', async () => {
    const { rerender } = render(
      <Providers>
        <DefaultSeo />
        <PageWithOwnTags />
      </Providers>,
    )
    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })

    rerender(
      <Providers>
        <DefaultSeo />
      </Providers>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([SEO.defaultDescription])
    })
  })
})

describe('canonicalUrl', () => {
  it.each([
    ['the homepage keeps its one slash', '/', `${SEO.siteUrl}/`],
    ['a page is named without a trailing slash', '/about', `${SEO.siteUrl}/about`],
    ['the slash address names the no-slash one, which the sitemap lists', '/issues/planet-climate/', `${SEO.siteUrl}/issues/planet-climate`],
    ['repeated trailing slashes go too', '/about//', `${SEO.siteUrl}/about`],
  ])('%s', (_, path, url) => {
    expect(canonicalUrl(path)).toBe(url)
  })

  it.each([
    [1, `${SEO.siteUrl}/issues/planet-climate`],
    [2, `${SEO.siteUrl}/issues/planet-climate?page=2`],
    [0, `${SEO.siteUrl}/issues/planet-climate`],
    [-3, `${SEO.siteUrl}/issues/planet-climate`],
  ])('a list on page %i names that page past the first', (pageNumber, url) => {
    expect(canonicalUrl('/issues/planet-climate/', pageNumber)).toBe(url)
  })
})

describe('DefaultSeo canonical link', () => {
  beforeEach(seedTemplateHead)
  afterEach(cleanup)

  it("names the page's own address, without its query, when the page sets none", async () => {
    render(
      <Providers path="/about/?ref=newsletter">
        <DefaultSeo />
        <Helmet>
          <title>About</title>
        </Helmet>
      </Providers>,
    )
    await waitFor(() => expect(canonicals()).toEqual([`${SEO.siteUrl}/about`]))
  })

  it("leaves exactly one canonical, the page's own, when the page sets one", async () => {
    const own = `${SEO.siteUrl}/stories/the-primary-slug`
    render(
      <Providers path="/stories/a-member-slug">
        <DefaultSeo />
        <Helmet>
          <link rel="canonical" href={own} />
        </Helmet>
      </Providers>,
    )
    await waitFor(() => expect(canonicals()).toEqual([own]))
  })

  it('follows the reader to the next page', async () => {
    const { rerender } = render(
      <Providers path="/methodology">
        <DefaultSeo />
      </Providers>,
    )
    await waitFor(() => expect(canonicals()).toEqual([`${SEO.siteUrl}/methodology`]))

    rerender(
      <HelmetProvider>
        <MemoryRouter initialEntries={['/privacy']} key="next">
          <DefaultSeo />
        </MemoryRouter>
      </HelmetProvider>,
    )
    await waitFor(() => expect(canonicals()).toEqual([`${SEO.siteUrl}/privacy`]))
  })
})
