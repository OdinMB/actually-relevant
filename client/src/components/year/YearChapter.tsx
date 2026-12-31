import { Link } from 'react-router-dom'
import type { PublicStory } from '@shared/types'
import { getCategoryColor } from '../../lib/category-colors'
import { hideIfBroken, hideOnError } from '../../lib/decorativeImage'
import StoryCard from '../StoryCard'
import { Reveal } from './Reveal'
import { MORE_LINK, YEAR_CONTAINER } from './YearHeading'

/*
 * One issue area of the year in review as a chapter (`.context/public-website.md`, "Year in review"): a
 * numbered heading ruled in the area's color, then its stories as a spread. The lead (its first story)
 * is a large card with the area's pattern, the next two stand beside it, the rest in a row below. Every
 * other chapter puts the lead on the right from lg up, so the chapters do not repeat one grid.
 */

/** Stories beside the lead; the rest go in the row below. */
const BESIDE_LEAD = 2

/** The row below takes as many columns as it has stories, up to three, so a short row leaves no empty slot. */
const BELOW_COLUMNS: Record<number, string> = { 1: '', 2: 'md:grid-cols-2', 3: 'md:grid-cols-3' }

export default function YearChapter({
  number,
  area,
  stories,
}: {
  /** The chapter's place among the areas, from 1 */
  number: number
  area: { slug: string; label: string; href: string }
  stories: PublicStory[]
}) {
  const [lead, ...rest] = stories
  if (!lead) return null
  const colors = getCategoryColor(area.slug)
  const beside = rest.slice(0, BESIDE_LEAD)
  const below = rest.slice(BESIDE_LEAD)
  const flip = number % 2 === 0
  const headingId = `year-${area.slug}-heading`

  return (
    <section id={`year-${area.slug}`} aria-labelledby={headingId} className={`${YEAR_CONTAINER} relative mt-20 scroll-mt-6 md:mt-28`}>
      {/* The area's illustration, faint behind the heading, as on the homepage; none on phones */}
      <img
        src={`/illustrations/${area.slug}.png`}
        alt=""
        width={176}
        height={176}
        loading="lazy"
        className="pointer-events-none absolute -top-16 right-2 hidden h-44 w-44 select-none opacity-[0.16] md:block"
        ref={hideIfBroken}
        onError={hideOnError}
      />
      <Reveal className="relative mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 border-b-2 pb-4" style={{ borderColor: colors.hex }}>
        <div className="flex min-w-0 items-end gap-4">
          <span aria-hidden="true" className="font-nexa text-6xl font-bold leading-[0.8] tabular-nums md:text-7xl" style={{ color: colors.textHex }}>
            {String(number).padStart(2, '0')}
          </span>
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-neutral-500">Top stories in</p>
            <h2 id={headingId} className="mt-1 text-2xl font-bold leading-tight text-neutral-900 sm:text-3xl md:text-4xl">
              {area.label}
            </h2>
          </div>
        </div>
        <Link to={area.href} className={MORE_LINK}>
          More in {area.label} &rarr;
        </Link>
      </Reveal>

      <div className="relative grid gap-5 lg:grid-cols-12">
        <Reveal className={beside.length > 0 ? `lg:col-span-7 ${flip ? 'lg:order-2' : ''}` : 'lg:col-span-12'}>
          <StoryCard story={lead} variant="featured" fullHeight />
        </Reveal>
        {beside.length > 0 && (
          <div className="grid gap-5 md:grid-cols-2 lg:col-span-5 lg:flex lg:flex-col">
            {beside.map((story, i) => (
              <Reveal key={story.id} delay={(i + 1) * 120} className="lg:flex-1">
                <StoryCard story={story} variant="equal" />
              </Reveal>
            ))}
          </div>
        )}
      </div>
      {below.length > 0 && (
        <div className={`relative mt-5 grid gap-5 ${BELOW_COLUMNS[Math.min(below.length, 3)] ?? ''}`}>
          {below.map((story, i) => (
            <Reveal key={story.id} delay={i * 120}>
              <StoryCard story={story} variant="compact" fullHeight />
            </Reveal>
          ))}
        </div>
      )}
    </section>
  )
}
