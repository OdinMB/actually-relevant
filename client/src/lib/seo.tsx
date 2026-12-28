import { ReactNode } from 'react'
import { Helmet } from 'react-helmet-async'
import { useLocation } from 'react-router-dom'
import { BRAND, SITE_NAME, SITE_URL } from '../config'
import { SITE_PROFILE } from '../siteProfile'

// Shared SEO constants
export const SEO = {
  siteName: SITE_NAME,
  siteUrl: SITE_URL,
  defaultTitle: `${SITE_NAME} - ${SITE_PROFILE.titleTagline}`,
  defaultDescription: `${BRAND.claim} ${BRAND.claimSupport}`,
  ogImage: `${SITE_URL}/images/og-image.png`,
  ogImageWidth: '1200',
  ogImageHeight: '630',
  twitterCard: 'summary_large_image' as const,
}

/**
 * Common OG meta tags that should appear on every page.
 * Use inside <Helmet> after page-specific tags.
 * Returns an array (not fragment) for react-helmet-async compatibility.
 * `imageType` adds og:image:type, for a page whose image the backend's link preview names with one.
 */
export function CommonOgTags({ image = SEO.ogImage, imageType }: { image?: string; imageType?: string }): ReactNode {
  return [
    <meta key="og:site_name" property="og:site_name" content={SEO.siteName} />,
    <meta key="og:image" property="og:image" content={image} />,
    ...(imageType ? [<meta key="og:image:type" property="og:image:type" content={imageType} />] : []),
    <meta key="og:image:width" property="og:image:width" content={SEO.ogImageWidth} />,
    <meta key="og:image:height" property="og:image:height" content={SEO.ogImageHeight} />,
    <meta key="twitter:card" name="twitter:card" content={SEO.twitterCard} />,
    <meta key="twitter:image" name="twitter:image" content={image} />,
  ]
}

/**
 * A page's canonical address: the site's origin and the path, with no query and no trailing slash
 * (the no-slash address is the one the sitemap and links use, `/<path>/` serves the same file), the
 * homepage keeping its one slash. A list split into pages by `?page=N` passes its page: past the
 * first, each page names itself (`?page=N`), so its own stories are not taken for duplicates of page 1's.
 */
export function canonicalUrl(pathname: string, page = 1): string {
  const url = `${SEO.siteUrl}${pathname.replace(/\/+$/, '') || '/'}`
  return page > 1 ? `${url}?page=${page}` : url
}

/**
 * Site-wide fallback head tags, rendered once above all routes.
 *
 * Helmet lets the innermost instance win per meta name/property, so any page
 * that sets its own description, og:* or twitter:* tag replaces the matching
 * default here. The same tags in index.html carry `data-rh="true"`, which tells
 * Helmet it owns them: on its first commit it removes them and writes this
 * merged set, so each page (prerendered or navigated client-side) ends up with
 * exactly one of each.
 *
 * Every page names itself as canonical (`canonicalUrl` of the current path)
 * unless it sets its own `rel="canonical"`, which wins as the innermost one.
 * index.html carries none: one fixed address would be wrong for every other
 * page the file is served for.
 *
 * No `article:author` default: only story pages carry it. StoryPage sets it
 * (and the backend injects it for crawlers, .context/seo.md).
 */
export function DefaultSeo(): ReactNode {
  const { pathname } = useLocation()
  return (
    <Helmet>
      <title>{SEO.defaultTitle}</title>
      <meta name="description" content={SEO.defaultDescription} />
      <link rel="canonical" href={canonicalUrl(pathname)} />
      <meta property="og:type" content="website" />
      <meta property="og:title" content={SEO.defaultTitle} />
      <meta property="og:description" content={SEO.defaultDescription} />
      <meta property="og:url" content={`${SEO.siteUrl}/`} />
      {CommonOgTags({})}
    </Helmet>
  )
}
