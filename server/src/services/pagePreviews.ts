/**
 * Which pages of the site get their own link preview, and what each one's says (.context/seo.md,
 * "Link previews"). Each entry reads its page's record and gives the values that page's Helmet
 * sets in the client, so a crawler that runs no JavaScript sees what a browser shows once the
 * page has loaded; `linkPreview.ts` writes them into the shell. Change a page's Helmet and its
 * entry here together. The static site's rewrites (render.yaml, `lib/linkPreviewPaths.ts`) send
 * these pages to the backend.
 */
import type { NewsletterEdition } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { config } from '../config.js'
import { GLOSSARY_AI_LABEL, OVERVIEW_AI_LABEL, PODCAST_TRANSCRIPT_DESCRIPTION_PREFIX } from '../lib/aiLabelCopy.js'
import { cutAtWord } from '../lib/plainText.js'
import { publicOverviewHead } from './overviewPublic.js'
import { publicGlossaryHead } from './glossaryPublic.js'
import type { PreviewedSection } from '../lib/linkPreviewPaths.js'
import { SITE_NAME, type LinkPreview, type PreviewTarget } from './linkPreview.js'
import { findStoryLinkPreview } from './storyPreview.js'
import { sectionImage, topicImage } from './sectionPreview.js'
import { findIssueLeadLine, findPublishedIssueHead, newsletterIssueUrl } from './newsletterArchive.js'
import { labeledTitle } from './newsletterEdition.js'
import { findPublishedEpisodeHead } from './podcastPublish.js'

// --- A newsletter issue, /newsletter/<slug> (IssueHead in NewsletterIssuePage.tsx) ---

/**
 * The issue page's title and card: its title, description and image. With a lead line
 * (`findIssueLeadLine`, the email's subject line: the week and the lead story's AI headline), the page
 * title and the card title carry it, and the image is the newsletter's with the website's "AI" badge,
 * the label that travels with the card. Without one (its stories all lost their pages, or its headings
 * predate the story markers), the page's own title and the plain newsletter image. The badge as the
 * label is the owner's decision (2026-11-05); this function and its mirror in `IssueHead` make the
 * choice.
 */
function newsletterIssueCard(
  issue: { title: string; edition: NewsletterEdition },
  description: string,
  aiTitle: string | null,
): Pick<LinkPreview, 'documentTitle' | 'title' | 'description' | 'image'> {
  // An Actually Uplifting issue's title names its edition, so it is not taken for the full issue of its week
  const pageTitle = `${labeledTitle(issue.edition, issue.title)} - ${config.site.name} Newsletter`
  return aiTitle
    ? { documentTitle: `${aiTitle} - ${config.site.name} Newsletter`, title: aiTitle, description, image: sectionImage('newsletter-issue') }
    : { documentTitle: pageTitle, title: pageTitle, description, image: sectionImage('newsletter') }
}

async function newsletterIssuePreview(slug: string): Promise<LinkPreview | null> {
  const issue = await findPublishedIssueHead(slug)
  if (!issue?.slug) return null
  return {
    ...newsletterIssueCard(
      issue,
      `${issue.title} of the ${config.site.name} weekly newsletter: the stories that matter to humanity this week, to read on the web.`,
      await findIssueLeadLine(issue),
    ),
    url: newsletterIssueUrl(issue.slug),
    type: 'article',
    publishedTime: (issue.publishedAt ?? issue.createdAt).toISOString(),
  }
}

// --- A podcast episode's transcript, /podcast/<id>/transcript (EpisodeHead in PodcastTranscriptPage.tsx) ---

/** The page's title, and its AI episode summary behind the AI label as the description. */
async function podcastTranscriptPreview(id: string): Promise<LinkPreview | null> {
  const episode = await findPublishedEpisodeHead(id)
  if (!episode) return null
  const title = `Transcript: ${episode.title} - ${SITE_NAME}`
  return {
    documentTitle: title,
    title,
    description: `${PODCAST_TRANSCRIPT_DESCRIPTION_PREFIX}${episode.summary}`,
    url: `${config.siteUrl}/podcast/${encodeURIComponent(episode.id)}/transcript`,
    type: 'article',
    image: sectionImage('podcast'),
    publishedTime: episode.publishedAt.toISOString(),
  }
}

// --- A topic page, /issues/<slug> (IssuePage.tsx); the four top-level topics are prerendered ---

async function topicPreview(slug: string): Promise<LinkPreview | null> {
  const issue = await prisma.issue.findFirst({ where: { slug }, select: { slug: true, name: true, intro: true, description: true } })
  if (!issue) return null
  const title = `${issue.name} - ${SITE_NAME}`
  return {
    documentTitle: title,
    title,
    description: issue.intro || issue.description,
    url: `${config.siteUrl}/issues/${issue.slug}`,
    type: 'website',
    image: topicImage(issue.slug),
  }
}

// --- An ongoing story, /ongoing/<slug> (OverviewPage.tsx), only while it is public ---

const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

/** The page's title and description as its Helmet sets them (`overviewHead` in the client), the AI label last, and the ongoing-story image with the "AI" badge. */
async function overviewPreview(slug: string): Promise<LinkPreview | null> {
  const o = await publicOverviewHead(slug)
  if (!o) return null
  const title = `${o.title}: ongoing story - ${SITE_NAME}`
  const count = `${o.stories} ${o.stories === 1 ? 'story' : 'stories'} since ${MONTH_YEAR.format(o.since)}`
  return {
    documentTitle: title,
    title,
    // Short enough that the 160-character cut never reaches the label
    description: `${count}, followed as one ongoing story. ${OVERVIEW_AI_LABEL}`,
    url: `${config.siteUrl}/ongoing/${encodeURIComponent(o.slug)}`,
    type: 'website',
    image: sectionImage('ongoing'),
  }
}

// --- A glossary entry, /glossary/<slug> (GlossaryPage.tsx), only while it is shown ---

/** The page's title as its Helmet sets it, its first sentence then the AI label as the description, and the glossary image with the "AI" badge. */
async function glossaryPreview(slug: string): Promise<LinkPreview | null> {
  const g = await publicGlossaryHead(slug)
  if (!g) return null
  const title = `${g.headword}: glossary - ${SITE_NAME}`
  // The first sentence cut at a word so the 160-character cut never reaches the label
  const first = cutAtWord(g.first, 158 - GLOSSARY_AI_LABEL.length)
  return {
    documentTitle: title,
    title,
    description: `${first} ${GLOSSARY_AI_LABEL}`,
    url: `${config.siteUrl}/glossary/${encodeURIComponent(slug)}`,
    type: 'article',
    image: sectionImage('glossary'),
  }
}

// --- The table ---

interface PagePreview {
  /** The page's record key from the path segments after the section; null for a path that is no such page. */
  keyOf(rest: (string | null)[]): string | null
  find(key: string): Promise<LinkPreview | null>
  /** A list the page splits by `?page=N` (IssuePage): past the first page, the page is part of its address. */
  paginated?: true
}

const onlySegment = (rest: (string | null)[]) => (rest.length === 1 ? (rest[0] ?? null) : null)

const PAGES: Record<PreviewedSection, PagePreview> = {
  // The first segment, whatever follows it: what the story-page route has always done
  stories: { keyOf: rest => rest[0] ?? null, find: findStoryLinkPreview },
  newsletter: { keyOf: onlySegment, find: newsletterIssuePreview },
  podcast: { keyOf: rest => (rest.length === 2 && rest[1] === 'transcript' ? (rest[0] ?? null) : null), find: podcastTranscriptPreview },
  issues: { keyOf: onlySegment, find: topicPreview, paginated: true },
  ongoing: { keyOf: onlySegment, find: overviewPreview },
  glossary: { keyOf: onlySegment, find: glossaryPreview },
}

function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment)
  } catch {
    return null
  }
}

/** The list page `?page=` names, read as IssuePage reads it: anything that is no number past 1 is the first page. */
function listPageOf(query: URLSearchParams): number {
  return Number.parseInt(query.get('page') ?? '1', 10) || 1
}

/**
 * The page with a preview at this path of the site (`/newsletter/week-43-2026`), or null when there is
 * none. `query` is the address's query: a list's later page (`?page=2`) names itself in its canonical
 * and og:url, and is cached apart.
 */
export function previewTargetOf(sitePath: string, query = new URLSearchParams()): PreviewTarget | null {
  const [section, ...rest] = sitePath.split('/').filter(Boolean).map(decodeSegment)
  const page = section && Object.hasOwn(PAGES, section) ? PAGES[section as PreviewedSection] : undefined
  const key = page?.keyOf(rest)
  if (!page || !key) return null
  const listPage = page.paginated ? listPageOf(query) : 1
  const ofListPage = listPage > 1 ? `?page=${listPage}` : ''
  return {
    key: `/${section}/${key}${ofListPage}`,
    find: async () => {
      const preview = await page.find(key)
      return preview && ofListPage ? { ...preview, url: `${preview.url}${ofListPage}` } : preview
    },
  }
}
