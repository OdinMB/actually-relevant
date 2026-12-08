import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStory, PublicStoryOverview } from '@shared/types'
import { sectionColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'
import AiText from '../ai/AiText'
import StoryCard from '../StoryCard'
import { ActivityStrip } from './ActivityStrip'
import { Dots } from './OngoingLink'
import { ongoingPath } from './OngoingTitle'
import { HOME_STRIP_DAYS } from './stripLayout'
import { storyCount } from './overviewCopy'

/** How many of a group's results show before "Show N more from this story". */
const GROUP_VISIBLE = 3

/**
 * The results of one ongoing story on the search page (`.context/public-website.md`, "Search"; the owner's
 * grouped results of 2026-12-04), in a box tinted in its section's color where its best-ranked result
 * would have stood: "Ongoing story · N stories · K of your results", its AI title as the link to it,
 * its three-month strip, then the results as the list's lines without an "Ongoing" tag or foot, the
 * first three and the rest behind "Show N more from this story". No AI badge of its own (the owner,
 * 2026-12-04: the results' badges cover it); `data-ai-generated` marks the box and its title.
 */
export function SearchOngoingGroup({ overview, stories }: { overview: PublicStoryOverview; stories: PublicStory[] }) {
  const titleId = useId()
  const listId = useId()
  const [expanded, setExpanded] = useState(false)
  const first = stories[0]
  if (!first) return null
  const color = sectionColor(first.issue ?? first.feed?.issue)
  const shown = expanded ? stories : stories.slice(0, GROUP_VISIBLE)
  const hidden = stories.length - GROUP_VISIBLE
  return (
    <AiText
      as="section"
      aria-labelledby={titleId}
      field="overview"
      className="my-4 rounded-xl border border-neutral-200 px-4 pb-2 pt-4 md:px-6 md:pt-5"
      style={{ backgroundColor: `${color.hex}0f` }}
    >
      <p className="flex flex-wrap items-center gap-x-1.5 text-[11px] font-bold uppercase tracking-wider" style={{ color: color.textHex }}>
        <Dots />
        <span>
          Ongoing story{overview.stories ? <> · {storyCount(overview.stories)}</> : null} · {stories.length} of your results
        </span>
      </p>
      <Link
        id={titleId}
        to={ongoingPath(overview.slug)}
        className={`group/title mt-1 inline-block rounded font-nexa text-xl font-bold leading-snug text-neutral-900 md:text-2xl ${FOCUS_RING}`}
      >
        <AiText field="title" className="underline-offset-4 group-hover/title:underline">
          {overview.title}
        </AiText>
        <span aria-hidden="true" className="ml-1.5" style={{ color: color.textHex }}>
          &rarr;
        </span>
      </Link>
      {overview.activity && <ActivityStrip activity={overview.activity} color={color.hex} days={HOME_STRIP_DAYS} labels className="mt-3 max-w-md" />}
      <div id={listId} className="mt-3">
        {shown.map(story => (
          <StoryCard key={story.id} story={story} variant="result" inGroup />
        ))}
      </div>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(e => !e)}
          className={`mb-2 block w-full rounded border-t border-neutral-200 pt-3 text-left text-sm font-semibold text-neutral-700 hover:text-brand-800 ${FOCUS_RING}`}
        >
          {expanded ? 'Show fewer' : `Show ${hidden} more from this story`}
        </button>
      )}
    </AiText>
  )
}
