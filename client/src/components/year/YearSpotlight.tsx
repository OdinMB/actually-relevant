import type { PublicStory } from '@shared/types'
import StoryCard from '../StoryCard'
import PullQuote from '../PullQuote'
import { Reveal } from './Reveal'
import YearHeading, { YEAR_CONTAINER } from './YearHeading'

/*
 * The year in review's story of the year (`.context/public-website.md`, "Year in review"): the highest-rated
 * story as the page's largest card, with its key quote beside it from lg up (under it below) in the
 * homepage's pull-quote style, which carries the quote's own AI note.
 */
export default function YearSpotlight({ year, story }: { year: number; story: PublicStory }) {
  return (
    // Tighter below lg, where it follows the h1 alone (YearHero), so its headline is on a phone's first screen
    <section id="year-top" aria-labelledby="year-top-heading" className={`${YEAR_CONTAINER} mt-6 scroll-mt-6 md:mt-10 lg:mt-16`}>
      <YearHeading id="year-top-heading" kicker={`No. 1 of ${year}`} title="The highest-rated story of the year" className="mb-4 md:mb-8 lg:mb-10" />
      <div className={story.quote ? 'grid items-center gap-2 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10' : ''}>
        <Reveal className="h-full">
          <StoryCard story={story} variant="spotlight" />
        </Reveal>
        {story.quote && (
          <Reveal delay={200}>
            <PullQuote story={story} />
          </Reveal>
        )}
      </div>
    </section>
  )
}
