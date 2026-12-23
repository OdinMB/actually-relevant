import { Fragment, useId } from 'react'
import type { PersonNote } from '@shared/types'
import { TEXT_LINK } from '../lib/control-classes'

interface PersonNoteBlockProps {
  note: PersonNote
  /** The heading level that fits under the page's own headings */
  headingLevel: 'h2' | 'h4'
  className?: string
}

/**
 * A one-off note a person wrote for a newsletter issue or podcast episode, in their own words: a
 * tinted box headed "A note from <name>" with its paragraphs, each bare https address a link (the
 * server found them; anything else stays text). Never AI-generated, so it has no "AI" badge and sits
 * outside every `data-ai-generated` element (.context/ai-transparency.md).
 */
export default function PersonNoteBlock({ note, headingLevel: Heading, className = '' }: PersonNoteBlockProps) {
  const headingId = useId()
  return (
    <section aria-labelledby={headingId} data-person-note className={`rounded-lg bg-pink-50 px-4 py-3 text-left ${className}`}>
      <Heading id={headingId} className="text-sm font-semibold text-neutral-900">
        A note from {note.signedBy}
      </Heading>
      {note.paragraphs.map((paragraph, i) => (
        <p key={i} className="mt-2 text-[15px] leading-relaxed text-neutral-700">
          {paragraph.map((span, j) =>
            span.href?.startsWith('https://') ? (
              <a key={j} href={span.href} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>
                {span.text}
              </a>
            ) : (
              <Fragment key={j}>{span.text}</Fragment>
            ),
          )}
        </p>
      ))}
    </section>
  )
}
