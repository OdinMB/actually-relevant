import type { CSSProperties } from 'react'
import { getCategoryColor, sectionSlugOf } from '../../lib/category-colors'
import type { ReviewMonth } from '../../lib/yearInReview'
import StoryCard from '../StoryCard'
import { Reveal } from './Reveal'
import YearHeading, { YEAR_CONTAINER } from './YearHeading'

/*
 * The year in review's "month by month" (`.context/public-website.md`, "Year in review"): a story a
 * month on a timeline, in calendar order. On phones one column beside a line on the left;
 * from md up the months alternate sides of a center line, each overlapping the one before by half its
 * height (each spans two of the grid's rows), so the year reads in half the height. The DOM order is the
 * calendar's, whatever the side, so keyboard and screen reader follow the year.
 */

const MONTH_NAME = new Intl.DateTimeFormat('en-US', { month: 'long', timeZone: 'UTC' })

function MonthEntry({ year, entry, index }: { year: number; entry: ReviewMonth; index: number }) {
  const { month, story } = entry
  const colors = getCategoryColor(sectionSlugOf(story.issue ?? story.feed?.issue))
  const left = index % 2 === 0
  // From md up: two rows a month, starting one row after the month before, alternating columns
  const place = { '--row': `${index + 1} / span 2`, '--col': left ? '1' : '2' } as CSSProperties
  return (
    <Reveal as="li" className="relative pb-8 pl-10 md:pb-10 md:pl-0 md:[grid-column:var(--col)] md:[grid-row:var(--row)]" style={place}>
      {/* The month's dot on the line, in the story's section color */}
      <span
        aria-hidden="true"
        className={`absolute left-[5px] top-2 h-3.5 w-3.5 rounded-full ring-4 ring-neutral-50 ${colors.dotBg} ${
          left ? 'md:left-auto md:-right-[calc(2rem+7px)]' : 'md:-left-[calc(2rem+7px)]'
        }`}
      />
      <p className={`mb-3 ${left ? 'md:text-right' : ''}`}>
        <time
          dateTime={`${year}-${String(month + 1).padStart(2, '0')}`}
          className="font-nexa text-2xl font-bold leading-none md:text-3xl"
          style={{ color: colors.textHex }}
        >
          {MONTH_NAME.format(new Date(Date.UTC(year, month, 1)))}
        </time>
      </p>
      {/* A block of its own height: the card fills its box, and the box takes the card's height, not the row's */}
      <div>
        <StoryCard story={story} variant="equal" />
      </div>
    </Reveal>
  )
}

/** `lead` says how the months' stories were chosen. */
export default function YearMonths({ year, months, lead }: { year: number; months: ReviewMonth[]; lead: string }) {
  if (months.length === 0) return null
  return (
    <section
      id="year-months"
      aria-labelledby="year-months-heading"
      className="mt-20 scroll-mt-6 border-y border-neutral-100 bg-neutral-50 py-14 md:mt-28 md:py-20"
    >
      <div className={YEAR_CONTAINER}>
        <YearHeading
          id="year-months-heading"
          kicker="The year as it happened"
          title={`${year}, month by month`}
          lead={lead}
          center
          className="mb-10 md:mb-14"
        />
        <div className="relative">
          {/* The line the months hang on: it draws itself down as it scrolls into view */}
          <Reveal className="reveal-spine absolute bottom-8 left-[11px] top-2 w-0.5 rounded-full bg-gradient-to-b from-brand-300 via-brand-200 to-brand-100 md:left-1/2 md:-ml-px" />
          <ol className="relative md:grid md:grid-cols-2 md:gap-x-16">
            {months.map((entry, i) => (
              <MonthEntry key={entry.story.id} year={year} entry={entry} index={i} />
            ))}
          </ol>
        </div>
      </div>
    </section>
  )
}
