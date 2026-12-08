import type { PublicStory } from '@shared/types'
import { getTitleLabel } from '../lib/title-label'
import AiBadge from './ai/AiBadge'
import AiText from './ai/AiText'
import { OngoingTag } from './overview/OngoingLink'

/**
 * Title-label row above a story headline in cards and the homepage hero: the "AI" badge
 * (announced as "AI-generated") and the AI-written topic label, marked `data-ai-generated="titleLabel"`
 * as on the story page. The badge shows even when a story has no label, because the headline and
 * summary next to it are AI-written.
 * `ongoing` (the section's colors) adds the "Ongoing" tag of a story in an ongoing story
 * (the owner, 2026-12-04); `small` drops its dots from md up so the row stays one line on
 * column and compact cards. The row wraps the tag rather than squeezing the label.
 */
export default function StoryTitleLabel({
  story,
  className = '',
  ongoing = null,
  small = false,
}: {
  story: Pick<PublicStory, 'titleLabel' | 'title' | 'sourceTitle'>
  className?: string
  ongoing?: { hex: string; textHex: string } | null
  small?: boolean
}) {
  const label = getTitleLabel(story)
  return (
    <span className={`flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs font-bold uppercase tracking-wider text-neutral-500 ${className}`.trim()}>
      {/* The space separates the badge's accessible name from the label; flex layout doesn't render it */}
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
        <AiBadge /> {label && <AiText field="titleLabel">{label}</AiText>}
      </span>
      {ongoing && (
        <>
          {' '}
          <OngoingTag color={ongoing} small={small} />
        </>
      )}
    </span>
  )
}
