import { Link } from 'react-router-dom'
import { ISSUE_LINKS } from '../../layouts/public/navLinks'
import { getCategoryColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'

/*
 * The homepage's slim banner linking the year in review (`.context/public-website.md`, "Year in review",
 * Homepage banner). It shows until `YEAR_REVIEW_BANNER_UNTIL` and never after, decided in the browser:
 * the component renders nothing from that moment, and the prerendered homepage, built while the date
 * held, carries a one-line script right after it that removes it before the page paints, so a static
 * file built in January never flashes it in February.
 */

/** The year the banner links. */
export const YEAR_REVIEW_BANNER_YEAR = 2026

/** The first moment the banner is no longer shown: 1 February 2027, 00:00 UTC. */
export const YEAR_REVIEW_BANNER_UNTIL = Date.UTC(2027, 1, 1)

/** The banner's element id, which its removal script finds it by. */
export const YEAR_REVIEW_BANNER_ID = 'year-review-banner'

/** Whether the banner shows at `now`. */
export function showsYearReviewBanner(now: Date = new Date()): boolean {
  return now.getTime() < YEAR_REVIEW_BANNER_UNTIL
}

/**
 * Runs where the prerendered HTML is parsed, never on a client render (React does not execute a script
 * it inserts): removes the banner when the static file outlived the cutoff.
 */
const REMOVE_AFTER_CUTOFF = `if(Date.now()>=${YEAR_REVIEW_BANNER_UNTIL}){var b=document.getElementById('${YEAR_REVIEW_BANNER_ID}');if(b)b.remove()}`

export default function YearReviewBanner({ now = new Date() }: { now?: Date }) {
  if (!showsYearReviewBanner(now)) return null
  const year = YEAR_REVIEW_BANNER_YEAR

  return (
    <>
      <div id={YEAR_REVIEW_BANNER_ID} className="relative border-b border-brand-100 bg-gradient-to-r lg:border-b-0 from-brand-50 via-white to-brand-50">
        <Link
          to={`/year/${year}`}
          className={`group mx-auto flex min-h-11 max-w-4xl items-center justify-center gap-2.5 px-3 py-2 text-center text-[13px] leading-5 text-neutral-800 sm:text-sm md:text-[15px] ${FOCUS_RING} focus-visible:ring-inset`}
        >
          {/* The four topics' colors, as on the year page's opening */}
          <span aria-hidden="true" className="hidden shrink-0 items-center gap-1 sm:flex">
            {ISSUE_LINKS.map(area => (
              <span key={area.slug} className={`h-2 w-2 rounded-full ${getCategoryColor(area.slug).dotBg}`} />
            ))}
          </span>
          <span>
            <span className="font-nexa font-bold">
              <span className="bg-gradient-to-r from-brand-700 to-brand-800 bg-clip-text text-transparent forced-colors:bg-none forced-colors:text-[LinkText]">
                {year} in review:
              </span>
            </span>{' '}
            <span className="underline decoration-brand-200 decoration-1 underline-offset-4 group-hover:decoration-brand-700">
              the stories that mattered most
            </span>
            <span
              aria-hidden="true"
              className="ml-1.5 inline-block font-bold text-brand-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5 motion-safe:group-focus-visible:translate-x-0.5"
            >
              →
            </span>
          </span>
        </Link>
        {/* A thin strip of the topics' colors along its foot, from lg up: below it the header's own strip sits just above */}
        <div aria-hidden="true" className="absolute inset-x-0 bottom-0 hidden h-0.5 opacity-60 lg:flex">
          {ISSUE_LINKS.map(area => (
            <span key={area.slug} className={`flex-1 ${getCategoryColor(area.slug).dotBg}`} />
          ))}
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: REMOVE_AFTER_CUTOFF }} />
    </>
  )
}
