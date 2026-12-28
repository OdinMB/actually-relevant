import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { render, waitFor, cleanup } from '@testing-library/react'
import { Helmet, HelmetProvider } from 'react-helmet-async'
import { DefaultSeo, SEO } from './seo'
import { MASTODON_PROFILE_URL } from '../config'
import { SITE_PROFILE } from '../siteProfile'
import { fillSiteHtml } from './siteHtml'

const PAGE_DESCRIPTION = 'A page-specific description.'
const STORY_AUTHOR = 'RelevanceAI by Actually Relevant'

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
      <HelmetProvider>
        <DefaultSeo />
        <PageWithOwnTags />
      </HelmetProvider>,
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
      <HelmetProvider>
        <DefaultSeo />
        <Helmet>
          <title>Untitled page</title>
        </Helmet>
      </HelmetProvider>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([SEO.defaultDescription])
    })
    expect(contents('meta[property="og:description"]')).toEqual([SEO.defaultDescription])
  })

  // A profile without a Mastodon account has no fediverse:creator (the fork leak test checks that)
  it.runIf(MASTODON_PROFILE_URL !== null)('keeps one fediverse:creator tag naming the Mastodon account in MASTODON_PROFILE_URL', async () => {
    render(
      <HelmetProvider>
        <DefaultSeo />
        <PageWithOwnTags />
      </HelmetProvider>,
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
      <HelmetProvider>
        <DefaultSeo />
        <PageWithOwnTags />
      </HelmetProvider>,
    )
    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    expect(contents('meta[property="article:author"]')).toEqual([])
  })

  it('keeps the article:author a story page sets, once, and drops it when navigating to another page', async () => {
    const { rerender } = render(
      <HelmetProvider>
        <DefaultSeo />
        <Helmet>
          <meta property="article:author" content={STORY_AUTHOR} />
        </Helmet>
      </HelmetProvider>,
    )
    await waitFor(() => {
      expect(contents('meta[property="article:author"]')).toEqual([STORY_AUTHOR])
    })

    rerender(
      <HelmetProvider>
        <DefaultSeo />
        <PageWithOwnTags />
      </HelmetProvider>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })
    expect(contents('meta[property="article:author"]')).toEqual([])
  })

  it('restores the generic description when navigating away from a page that set its own', async () => {
    const { rerender } = render(
      <HelmetProvider>
        <DefaultSeo />
        <PageWithOwnTags />
      </HelmetProvider>,
    )
    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([PAGE_DESCRIPTION])
    })

    rerender(
      <HelmetProvider>
        <DefaultSeo />
      </HelmetProvider>,
    )

    await waitFor(() => {
      expect(contents('meta[name="description"]')).toEqual([SEO.defaultDescription])
    })
  })
})
