import { SOCIAL_POST_AI_SEGMENT } from '../lib/aiLabelCopy.js'
import { servedSources } from './storySources.js'

export interface MetaLineParts {
  issueName: string | null
  emotionTag: string | null
  publisherName: string
  /**
   * A researched story's outside sources, when it has at least two (3+ sources with the original,
   * `servedSources`, the cards' count): "found on Publisher + N sources". Null or absent: "found on Publisher".
   */
  extraSources?: number | null
}

/** The fewest characters a post's blurb keeps: below it, the metadata line drops its sources count (`fitSources`). */
export const MIN_BLURB_WITH_SOURCES = 150

/** A story a channel can draft a post for: generateDraft refuses one without a title or summary. */
export interface SocialDraftStory {
  id: string
  title: string
  titleLabel: string | null
  summary: string
  relevanceSummary: string | null
  emotionTag: string | null
  /** Its slug and parent's, where read, give Bluesky's hashtags (`socialHashtags.ts`). */
  issue: { name: string; slug?: string; parent?: { slug: string } | null } | null
  feed: { title: string; displayTitle: string | null }
  /** The stored summary of a researched story's outside sources (`storySources.ts`); absent or null for none. */
  sourceSummary?: unknown
}

/** The metadata line's parts for a story: its issue, emotion and publisher (display title first), and its outside sources' count. */
export function draftMetaParts(story: SocialDraftStory): MetaLineParts {
  return {
    issueName: story.issue?.name ?? null,
    emotionTag: story.emotionTag,
    publisherName: story.feed.displayTitle || story.feed.title,
    extraSources: servedSources(story.sourceSummary)?.count ?? null,
  }
}

/**
 * The parts with the sources count only where it fits: kept while the channel's blurb budget with it
 * (`maxBlurb`) stays at least `MIN_BLURB_WITH_SOURCES`, else dropped, so the count never squeezes the blurb.
 */
export function fitSources<P extends MetaLineParts>(parts: P, maxBlurb: (parts: P) => number): P {
  if (!parts.extraSources || maxBlurb(parts) >= MIN_BLURB_WITH_SOURCES) return parts
  return { ...parts, extraSources: null }
}

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/**
 * Metadata line shared by the Bluesky and Mastodon posts:
 * "Issue | Emotion | found on Publisher | AI-generated", "found on Publisher + 4 sources" for a
 * researched story with outside sources where it fits (`fitSources`). Missing segments are left out.
 * The AI label rides in every post, because a reader of a single post never sees the bio
 * (AI Act Art. 50(4)). Each channel's blurb limit is computed from this line's length.
 */
export function buildMetaLine(parts: MetaLineParts): string {
  const foundOn = parts.extraSources ? `${parts.publisherName} + ${parts.extraSources} sources` : parts.publisherName
  const segments = [parts.issueName, parts.emotionTag ? capitalize(parts.emotionTag) : null, `found on ${foundOn}`, SOCIAL_POST_AI_SEGMENT].filter(Boolean)
  return segments.join(' | ')
}
