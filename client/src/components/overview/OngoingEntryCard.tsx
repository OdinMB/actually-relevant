import { useId } from 'react'
import type { HomepageOngoing } from '@shared/types'
import type { CategoryColor } from '../../lib/category-colors'
import { ActivityStrip } from './ActivityStrip'
import { HOME_STRIP_DAYS } from './stripLayout'
import { LatestStoryLine } from './LatestStoryLine'
import { OngoingTitleLink } from './OngoingTitle'
import { storyCount } from './overviewCopy'

/** Three dots, fading: the "Ongoing" eyebrow's mark. */
function DotsIcon({ color }: { color: string }) {
  return (
    <span aria-hidden="true" className="inline-flex gap-[3px]">
      {[1, 0.7, 0.4].map(opacity => (
        <span key={opacity} className="h-1 w-1 rounded-full" style={{ backgroundColor: color, opacity }} />
      ))}
    </span>
  )
}

/**
 * One development as a homepage card (`.context/public-website.md`, "Homepage"; the owner's H5 of
 * 2026-12-03): sized like a compact story card, so the layout can put it in any story slot (today the
 * section's last compact slot): "Ongoing · N stories", its title as the link to its page, the three-
 * month strip, and its latest story. `data-ai-generated="overview"` marks it, as its predecessor.
 * Sized by its content, as a compact card: in Layout A's stacked column a full height would stretch it
 * past the section. A grid row stretches it to the row's height, and the latest story then sits at
 * the bottom.
 */
export function OngoingEntryCard({ ongoing, color }: { ongoing: HomepageOngoing; color: CategoryColor }) {
  const headingId = useId()
  return (
    <article
      aria-labelledby={headingId}
      data-ai-generated="overview"
      data-testid="section-ongoing"
      className={`relative flex flex-col border-l-4 ${color.border} rounded-r-lg bg-white px-4 py-3.5`}
    >
      <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider" style={{ color: color.textHex }}>
        <DotsIcon color={color.hex} /> Ongoing · {storyCount(ongoing.stories)}
      </p>
      <h3 id={headingId} className="mt-1.5 font-nexa text-[17px] font-bold leading-snug text-neutral-900">
        <OngoingTitleLink slug={ongoing.slug} title={ongoing.title} arrowColor={color.textHex} />
      </h3>
      <ActivityStrip activity={ongoing.activity} color={color.hex} days={HOME_STRIP_DAYS} labels className="mt-3" />
      <LatestStoryLine story={ongoing.latest} layout="inline" className="mt-auto pt-3" />
    </article>
  )
}
