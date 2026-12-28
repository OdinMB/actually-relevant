/**
 * The newsletter's public web edition (.context/newsletter-podcast.md, "Web edition"): an issue
 * is public once its admin status is `published`, at `/newsletter/<slug>`, listed on
 * `/newsletter` (whose old `/newsletter/archive` URL redirects there) and in the sitemap. Unpublishing takes it off the web again; its slug
 * and first publication date stay, so republishing restores the same URL. Publishing and
 * unpublishing are moves of `newsletterLifecycle.ts`; this module holds slugs and the public reads.
 */
import { type NewsletterEdition, Prisma } from '@prisma/client'
import prisma from '../lib/prisma.js'
import { editionCopy } from './newsletterEdition.js'
import { config } from '../config.js'
import { paginate } from '../lib/paginate.js'
import { isUniqueViolation } from '../utils/errors.js'
import { NEWSLETTER_TOP_LABEL } from '../lib/aiLabelCopy.js'
import { renderNote } from '../lib/noteText.js'
import { AI_GENERATED_NEWSLETTER_FIELDS, IPTC_TRAINED_ALGORITHMIC_MEDIA } from '../lib/aiProvenance.js'
import { storyHeadings, storyHeadlines, storyMarker, toWebMarkdown } from './newsletterContent.js'
import { byRelevance, inboxStoriesOf, leadLine, topHeadlines } from './newsletterInbox.js'

/** Path segments under /newsletter/ that belong to pages or redirects, never to an issue. */
const RESERVED_SLUGS = new Set(['archive'])
const SLUG_MAX_LENGTH = 80

/**
 * "Week 42, 2026" -> "week-42-2026", and "actually-uplifting-week-42-2026" for an Actually Uplifting
 * issue, so the two editions' issues of one week never compete for a slug. The migration that added
 * slugs backfilled with the same rule.
 */
export function newsletterSlugBase(title: string, edition: NewsletterEdition = 'full'): string {
  const fromTitle =
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'issue'
  const base = `${editionCopy(edition).slugPrefix}${fromTitle}`
  return RESERVED_SLUGS.has(base) ? `${base}-issue` : base.slice(0, SLUG_MAX_LENGTH)
}

/** The issue's slug, assigning a free one from its edition and title the first time. Never changes it. */
export async function ensureNewsletterSlug(newsletter: { id: string; title: string; edition: NewsletterEdition; slug?: string | null }): Promise<string> {
  if (newsletter.slug) return newsletter.slug
  const base = newsletterSlugBase(newsletter.title, newsletter.edition)
  for (let n = 1; n <= 50; n++) {
    const candidate = n === 1 ? base : `${base}-${n}`
    const taken = await prisma.newsletter.findFirst({ where: { slug: candidate }, select: { id: true } })
    if (taken) continue
    try {
      await prisma.newsletter.update({ where: { id: newsletter.id }, data: { slug: candidate } })
      return candidate
    } catch (err) {
      // Taken between the check and the write: try the next one
      if (isUniqueViolation(err)) continue
      throw err
    }
  }
  throw new Error('Could not find a free newsletter slug')
}

/** Public web address of an issue. */
export function newsletterIssueUrl(slug: string): string {
  return `${config.siteUrl}/newsletter/${slug}`
}

const PUBLIC_WHERE = { status: 'published', slug: { not: null } } as const satisfies Prisma.NewsletterWhereInput

/** Newest first: the archive's order and the feed's. */
const NEWEST_FIRST: Prisma.NewsletterOrderByWithRelationInput[] = [{ publishedAt: 'desc' }, { createdAt: 'desc' }]

/** How many story headlines the archive lists under an issue. */
const ARCHIVE_HEADLINES = 3

const SUMMARY_SELECT = { slug: true, title: true, edition: true, publishedAt: true, createdAt: true, selectedStoryIds: true } satisfies Prisma.NewsletterSelect

/** A public issue as the archive lists it without its headlines: as the feed lists it, and as a story page names the issue the story was in. */
function toIssueSummary(issue: Prisma.NewsletterGetPayload<{ select: typeof SUMMARY_SELECT }>) {
  return {
    slug: issue.slug!,
    title: issue.title,
    edition: issue.edition,
    publishedAt: (issue.publishedAt ?? issue.createdAt).toISOString(),
    storyCount: issue.selectedStoryIds.length,
  }
}

/**
 * The public issues, newest first: both editions', or one edition's. Each carries the headlines of its
 * three most relevant stories, ranked as its email's subject and preview text rank them
 * (`topHeadlines`); its content is read for them and never handed on, and one query reads the ratings
 * of the whole page's stories.
 */
export async function listPublishedIssues(page: number, pageSize: number, edition?: NewsletterEdition) {
  const where: Prisma.NewsletterWhereInput = edition ? { ...PUBLIC_WHERE, edition } : PUBLIC_WHERE
  const result = await paginate({
    findMany: () =>
      prisma.newsletter.findMany({
        where,
        orderBy: NEWEST_FIRST,
        skip: (page - 1) * pageSize,
        take: pageSize,
        select: { ...SUMMARY_SELECT, content: true },
      }),
    count: () => prisma.newsletter.count({ where }),
    page,
    pageSize,
  })
  const stories = await inboxStoriesOf(result.data.map(issue => issue.content))
  return {
    ...result,
    data: result.data.map((issue, i) => ({ ...toIssueSummary(issue), topHeadlines: topHeadlines(stories[i] ?? [], ARCHIVE_HEADLINES) })),
  }
}

/** The newest public issues of both editions, for the RSS feed: no headlines, so no issue's content is read. */
export async function listNewestIssues(limit: number) {
  const issues = await prisma.newsletter.findMany({ where: PUBLIC_WHERE, orderBy: NEWEST_FIRST, take: limit, select: SUMMARY_SELECT })
  return issues.map(toIssueSummary)
}

/**
 * The first public issue that carried the story, as the archive lists it without its headlines: the
 * story is on its shortlist or named by a story heading in its content, the stories its web edition
 * shows (`getPublishedIssue`). Null when no public issue did.
 */
export async function findFirstIssueWithStory(storyId: string) {
  const issue = await prisma.newsletter.findFirst({
    where: { ...PUBLIC_WHERE, OR: [{ selectedStoryIds: { has: storyId } }, { content: { contains: storyMarker(storyId) } }] },
    orderBy: [{ publishedAt: 'asc' }, { createdAt: 'asc' }],
    select: SUMMARY_SELECT,
  })
  return issue && toIssueSummary(issue)
}

/** Slugs and dates of every public issue, for the sitemap. */
export async function listPublishedIssueDates(): Promise<{ slug: string; publishedAt: Date }[]> {
  const issues = await prisma.newsletter.findMany({
    where: PUBLIC_WHERE,
    select: { slug: true, publishedAt: true, createdAt: true },
    orderBy: { publishedAt: 'desc' },
  })
  return issues.map(issue => ({ slug: issue.slug!, publishedAt: issue.publishedAt ?? issue.createdAt }))
}

/** A public issue's title, stored content and dates, or null unless it is published: what its link preview reads. */
export async function findPublishedIssueHead(slug: string) {
  return prisma.newsletter.findFirst({
    where: { ...PUBLIC_WHERE, slug },
    select: { slug: true, title: true, edition: true, content: true, publishedAt: true, createdAt: true },
  })
}

type IssueText = { title: string; edition: NewsletterEdition; content: string }

/**
 * The issue's lead line: `leadLine()`, the email subject's form ("Week 43: <headline>", led by the
 * edition's label for Actually Uplifting), of the issue's most relevant story that still has a page,
 * its heading as the issue shows it. `published` are the issue's stories that still have one. Null
 * when no marked heading names one of them (its stories all lost their pages, or its headings predate
 * the story markers). The web edition's page title and link preview carry it (`IssueHead` in
 * NewsletterIssuePage.tsx, `pagePreviews.ts`); it holds the lead's AI headline.
 */
function issueLeadLine(issue: IssueText, published: { id: string; relevance: number | null }[]): string | null {
  const relevance = new Map(published.map(story => [story.id, story.relevance]))
  const candidates = storyHeadings(issue.content).flatMap(({ headline, storyId }) =>
    storyId && relevance.has(storyId) ? [{ headline, relevance: relevance.get(storyId) ?? null }] : [],
  )
  const lead = byRelevance(candidates)[0]
  return lead ? leadLine(issue.title, lead.headline, editionCopy(issue.edition).label) : null
}

/** The issue's lead line (`issueLeadLine`), reading its stories' pages and ratings; no query when no heading is marked. */
export async function findIssueLeadLine(issue: IssueText): Promise<string | null> {
  const ids = [...new Set(storyHeadings(issue.content).flatMap(heading => (heading.storyId ? [heading.storyId] : [])))]
  if (ids.length === 0) return null
  const published = await prisma.story.findMany({
    where: { id: { in: ids }, status: 'published', slug: { not: null } },
    select: { id: true, relevance: true },
  })
  return issueLeadLine(issue, published)
}

/**
 * One public issue with its stories, or null unless it is published. The stories are those its
 * content's story headings name (`newsletterContent.ts`) plus its shortlist; a marked story's
 * `headline` is its heading as it stands in the content, an unmarked one's (an issue generated
 * before the marker) its title, which is what that heading was generated from. `leadLine` is
 * `issueLeadLine`, picked from these stories. `note` is the one-off note a person wrote for the issue
 * (not AI-generated, so not in `aiGenerated.fields`), or null.
 */
export async function getPublishedIssue(slug: string) {
  const issue = await prisma.newsletter.findFirst({
    where: { ...PUBLIC_WHERE, slug },
    select: {
      slug: true,
      title: true,
      edition: true,
      content: true,
      publishedAt: true,
      createdAt: true,
      selectedStoryIds: true,
      notePlacement: { select: { note: { select: { body: true, signedBy: true } } } },
    },
  })
  if (!issue) return null

  const markedHeadlines = new Map(storyHeadlines(issue.content).map(h => [h.storyId, h.headline]))
  const storyIds = [...new Set([...markedHeadlines.keys(), ...issue.selectedStoryIds])]
  const stories = storyIds.length
    ? await prisma.story.findMany({
        where: { id: { in: storyIds } },
        select: {
          id: true,
          slug: true,
          status: true,
          relevance: true,
          title: true,
          titleLabel: true,
          sourceTitle: true,
          sourceUrl: true,
          feed: { select: { title: true, displayTitle: true } },
        },
      })
    : []
  const withPages = stories.filter(story => story.status === 'published' && story.slug)

  return {
    slug: issue.slug!,
    title: issue.title,
    edition: issue.edition,
    publishedAt: (issue.publishedAt ?? issue.createdAt).toISOString(),
    leadLine: issueLeadLine(issue, withPages),
    aiLabel: NEWSLETTER_TOP_LABEL,
    note: issue.notePlacement ? renderNote(issue.notePlacement.note) : null,
    content: toWebMarkdown(issue.content),
    stories: stories.map(story => ({
      // The `## ` heading this story has in the content, to match it there
      headline: markedHeadlines.get(story.id) ?? (story.title || story.sourceTitle),
      title: story.title,
      titleLabel: story.titleLabel,
      sourceTitle: story.sourceTitle,
      sourceUrl: story.sourceUrl,
      publisher: story.feed?.displayTitle || story.feed?.title || '',
      // Only a published story has a page to link to
      slug: story.status === 'published' ? story.slug : null,
    })),
    aiGenerated: { fields: [...AI_GENERATED_NEWSLETTER_FIELDS], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
  }
}

export type PublicNewsletterIssue = NonNullable<Awaited<ReturnType<typeof getPublishedIssue>>>
