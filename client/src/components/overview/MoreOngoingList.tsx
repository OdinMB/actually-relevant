import { useId } from 'react'
import { Link } from 'react-router-dom'
import type { HomepageOngoing } from '@shared/types'
import type { CategoryColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'
import AiText from '../ai/AiText'
import { ActivityStrip, MonthAxis } from './ActivityStrip'
import { HOME_STRIP_DAYS } from './stripLayout'
import { ongoingPath, OngoingTitleText } from './OngoingTitle'
import { shortDay, storyCount } from './overviewCopy'

/** Title, strip, count and day from md up. */
const ROW = 'md:grid md:grid-cols-[minmax(0,1fr)_13rem_7rem] md:items-center md:gap-x-4'
/** Lines a phone shows. */
const PHONE_LINES = 3

/**
 * The boxed "More ongoing in <Section>" under a homepage section (`.context/public-website.md`,
 * "Homepage"; the owner's H5 of 2026-12-03, every section since 2026-12-04): the section's developments no story shown is part of, one line
 * each (title, the three-month strip, count and last day), the months above the strips from md up,
 * and "All N" to `/ongoing`. On phones three lines, the title above its strip.
 * `data-ai-generated="overview"` marks it: the titles are AI-written.
 */
export function MoreOngoingList({
  ongoing,
  total,
  sectionName,
  color,
}: {
  ongoing: HomepageOngoing[]
  total: number
  sectionName: string
  color: CategoryColor
}) {
  const headingId = useId()
  if (ongoing.length === 0) return null
  return (
    <AiText
      as="aside"
      aria-labelledby={headingId}
      field="overview"
      className="mt-5 rounded-r-lg border border-l-4 border-neutral-200 bg-white px-4 pb-1 pt-3"
      style={{ borderLeftColor: color.hex }}
    >
      <div className="mb-1 flex items-baseline justify-between gap-3">
        <h3 id={headingId} className="text-xs font-bold uppercase tracking-wider text-neutral-500">
          More ongoing in {sectionName}
        </h3>
        <Link
          to="/ongoing"
          className={`inline-flex min-h-6 items-center gap-1 rounded text-xs font-semibold text-brand-700 hover:text-brand-800 ${FOCUS_RING}`}
        >
          All {total}
          <span className="sr-only"> ongoing stories</span> <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
      <div className={`hidden pb-1 text-[10px] uppercase tracking-wider text-neutral-400 ${ROW}`}>
        <span />
        <MonthAxis days={HOME_STRIP_DAYS} />
        <span />
      </div>
      <ul>
        {ongoing.map((d, i) => (
          <li key={d.slug} className={i >= PHONE_LINES ? 'hidden md:block' : undefined}>
            <Link to={ongoingPath(d.slug)} className={`group block border-t border-neutral-100 py-2 ${ROW} ${FOCUS_RING}`}>
              <OngoingTitleText
                title={d.title}
                className="block font-nexa text-[14px] font-bold text-neutral-900 underline-offset-4 group-hover:underline md:truncate"
              />
              <ActivityStrip activity={d.activity} color={color.hex} days={HOME_STRIP_DAYS} height={12} dot={6} className="mt-1.5 md:mt-0" />
              <span className="hidden whitespace-nowrap text-right text-xs tabular-nums text-neutral-500 md:block">
                {storyCount(d.stories)}
                {d.lastEntryAt && <> · {shortDay(d.lastEntryAt)}</>}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </AiText>
  )
}
