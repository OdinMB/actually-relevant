import { useId } from 'react'
import { Link } from 'react-router-dom'
import type { HomepageOngoing } from '@shared/types'
import { getCategoryColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'
import AiBadge from '../ai/AiBadge'
import { storyCount } from './overviewCopy'

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })

/**
 * A homepage section's ongoing-story card (`.context/public-website.md`, "Homepage"; the owner's pick of
 * 2026-12-02, proposal `2026-12-02_cards-timelines-sources.md`, topic 3): in the place of the section's
 * last compact story card and framed like one, it names up to two open ongoing stories of the section's
 * area that no story in the section is part of (`ongoingForSection`), each title behind its badge with
 * its count and newest story's day, linking its timeline, then "All ongoing stories". No AI label beyond
 * the badge each title already carries (the owner, 2026-12-02); `data-ai-generated="overview"` marks it.
 */
export function SectionOngoingCard({ ongoing, section }: { ongoing: HomepageOngoing[]; section: string }) {
  const headingId = useId()
  const colors = getCategoryColor(section)
  if (ongoing.length === 0) return null
  return (
    <article
      aria-labelledby={headingId}
      data-ai-generated="overview"
      data-testid="section-ongoing"
      className={`relative border-l-4 ${colors.border} rounded-r-lg bg-white px-4 py-4`}
    >
      <h3 id={headingId} className="mb-2 text-xs font-bold uppercase tracking-wider text-neutral-500">
        Ongoing stories
      </h3>
      <ul className="space-y-2.5">
        {ongoing.map(d => (
          <li key={d.slug}>
            <Link to={`/ongoing/${encodeURIComponent(d.slug)}`} className={`group block rounded ${FOCUS_RING}`}>
              {/* The story cards' headline face, so the card reads as one of them */}
              <span className="block font-nexa text-base font-bold leading-snug text-neutral-900 transition-colors group-hover:text-brand-800">
                <AiBadge className="mr-1.5 align-[2px] text-neutral-600" /> {d.title}
              </span>{' '}
              <span className="mt-0.5 block text-xs text-neutral-500">
                {storyCount(d.stories)}
                {d.lastEntryAt && <> · latest {SHORT_DAY.format(new Date(d.lastEntryAt))}</>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Link
        to="/ongoing"
        className={`mt-3 inline-flex min-h-6 items-center gap-1 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 ${FOCUS_RING}`}
      >
        All ongoing stories <span aria-hidden="true">&rarr;</span>
      </Link>
    </article>
  )
}
