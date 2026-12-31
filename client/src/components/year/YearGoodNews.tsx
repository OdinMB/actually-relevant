import type { PublicStory } from '@shared/types'
import { BRAND } from '../../config'
import StoryCard from '../StoryCard'
import { Reveal } from './Reveal'
import YearHeading, { YEAR_CONTAINER } from './YearHeading'

/*
 * The year in review's good news (`.context/public-website.md`, "Year in review"), right after the story
 * of the year: the hand-picked good news of a year with picks, else the stories tagged uplifting that the
 * months and areas did not show, on a warm band with a low sun in its corner, linking the Actually
 * Uplifting edition. The sun is drawn in CSS and still: decorative, and nothing on it moves.
 */
export default function YearGoodNews({ year, stories }: { year: number; stories: PublicStory[] }) {
  if (stories.length === 0) return null
  return (
    <section
      id="year-good-news"
      aria-labelledby="year-good-news-heading"
      className="relative mt-20 scroll-mt-6 overflow-hidden bg-gradient-to-br from-amber-50 via-orange-50 to-brand-50 py-14 md:mt-28 md:py-20"
    >
      <div aria-hidden="true" className="pointer-events-none absolute -right-40 -top-40 h-[30rem] w-[30rem] select-none">
        <div className="absolute inset-0 rounded-full bg-[repeating-conic-gradient(rgba(251,191,36,0.16)_0deg_5deg,transparent_5deg_15deg)] [mask-image:radial-gradient(circle,black_25%,transparent_70%)]" />
        <div className="absolute inset-[30%] rounded-full bg-gradient-to-br from-amber-200 to-orange-200 opacity-70" />
      </div>
      <div className={`${YEAR_CONTAINER} relative`}>
        <YearHeading
          id="year-good-news-heading"
          kicker="Reasons for hope"
          accent="#b45309"
          title={`The good news of ${year}`}
          more={{ to: '/uplifting', label: `More in ${BRAND.upliftingEdition}` }}
        />
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {stories.map((story, i) => (
            <Reveal key={story.id} delay={(i % 3) * 120}>
              <StoryCard story={story} variant="equal" />
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  )
}
