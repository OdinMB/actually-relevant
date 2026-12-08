import { Link } from 'react-router-dom'
import type { PublicStory } from '@shared/types'
import { headlineField } from '../lib/title-label'
import AiBadge from './ai/AiBadge'
import AiText from './ai/AiText'
import { AI_DISCLOSURE_COPY } from './ai/aiDisclosureCopy'

type PullQuoteVariant = 'centered' | 'highlight'

interface PullQuoteProps {
  story: PublicStory
  variant?: PullQuoteVariant
}

/**
 * Displays a pull-quote from a story in one of two visual styles.
 *
 * - **centered**: Large centered text with oversized decorative quotation marks.
 * - **highlight**: Full-width category-tinted strip with centered quote.
 */
export default function PullQuote({ story, variant = 'centered' }: PullQuoteProps) {
  if (!story.quote) return null

  const hasPersonAttribution = story.quoteAttribution && story.quoteAttribution !== 'Original article'

  // AI picked (and may have translated) a real person's words: the badge stands inline in the note
  // ("chosen by [AI], may be translated") as the line's only "AI".
  const { lead, tail } = AI_DISCLOSURE_COPY.quoteNoteInline
  // The story's AI headline, marked by its API field; a source's own headline is not AI-written
  const storyLink = (
    <AiText
      as={Link}
      to={`/stories/${story.slug}`}
      className="text-brand-700 hover:text-brand-800 underline decoration-brand-300 hover:decoration-brand-500 focus-visible:ring-2 focus-visible:ring-brand-500 rounded px-0.5"
      field={headlineField(story)}
    >
      {story.title || story.sourceTitle}
    </AiText>
  )
  const attribution = (
    <footer className="mt-3 text-sm text-neutral-500">
      &mdash;{' '}
      {hasPersonAttribution ? (
        <>
          {story.quoteAttribution}, quoted in &ldquo;
          {storyLink}
          &rdquo;
        </>
      ) : (
        <>from {storyLink}</>
      )}
      {' · '}
      {/* Browsers may break around the inline-block badge, which once left the comma alone on the
          next line. The note is short, so it stays on one line as a whole. */}
      <span className="whitespace-nowrap">
        {lead} <AiBadge accessibleName={AI_DISCLOSURE_COPY.badgeText} className="align-middle" />
        {tail}
      </span>
    </footer>
  )

  // === CENTERED variant (editorial) ===
  // Marked as the story page marks its key quote: the AI picked (and may have translated) it and wrote the attribution
  if (variant === 'centered') {
    return (
      <AiText as="div" className="py-8 md:py-10 text-center max-w-2xl mx-auto" field="quote quoteAttribution">
        <div className="relative">
          {/* Large decorative open-quote */}
          <span
            aria-hidden="true"
            className="block text-brand-200 leading-none select-none pointer-events-none"
            style={{ fontSize: '6rem', fontFamily: 'Georgia, "Times New Roman", serif' }}
          >
            &ldquo;
          </span>
          <blockquote className="-mt-8">
            {/* No italic — avoids loading Roboto-Italic; decorative quotes provide visual distinction */}
            <p className="text-xl md:text-2xl text-neutral-700 leading-relaxed px-4">{story.quote}</p>
          </blockquote>
          {attribution}
        </div>
      </AiText>
    )
  }

  // Only centered variant is used — always the big decorative quotation mark style.
  return null
}

/**
 * Select a pull-quote variant based on section index for visual rotation.
 * Currently always returns 'centered' (large decorative quotation mark).
 */
export function getQuoteVariant(_index: number): PullQuoteVariant {
  return 'centered'
}
