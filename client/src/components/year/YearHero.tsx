import type { ReactNode } from 'react'
import { ISSUE_LINKS } from '../../layouts/public/navLinks'
import { getCategoryColor, hexToRgba } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'

/*
 * The year in review's opening (`.context/public-website.md`, "Year in review"): a kicker, the h1 with
 * the year as display type in the brand gradient, the topics' color strip, the intro, and once the
 * stories are in, a contents row linking each section on the page. Still: nothing in it animates, since
 * the static HTML shows it before the app starts and an entrance would replay then.
 *
 * From lg the intro and the contents row sit beside the year, and the lead (the story of the year)
 * follows the opening. Below lg the opening is only the h1 and its strip, so the lead's headline is on
 * the first screen of a phone, and the intro and contents row follow the lead. One copy of each in the
 * HTML, in the order h1, intro, contents, lead: screen readers and the keyboard meet the intro before
 * the story, and below lg CSS `order` moves it after the story, with the opening's wrappers
 * `display: contents` so the h1's band, the intro and the lead are siblings in one column.
 */

/** A section of the page the contents row links: its element id and its label. */
export interface ContentsEntry {
  id: string
  label: string
  /** The dot's color class, for an issue area */
  dotClass?: string
}

/** A soft wash of the topics' colors behind the type. */
function Wash({ className }: { className: string }) {
  return (
    <div aria-hidden="true" className={`pointer-events-none absolute inset-0 select-none ${className}`}>
      {ISSUE_LINKS.map((area, i) => (
        <div
          key={area.slug}
          className="absolute h-72 w-72 rounded-full blur-3xl md:h-96 md:w-96"
          style={{
            backgroundColor: hexToRgba(getCategoryColor(area.slug).hex, 0.16),
            left: `${[-6, 70, 8, 78][i % 4]}%`,
            top: `${[-10, -14, 48, 52][i % 4]}%`,
          }}
        />
      ))}
    </div>
  )
}

/** The opening's band: the h1's alone below lg, the year's and the intro's from lg (written out twice, for Tailwind to find) */
const BAND = 'border-b border-neutral-100 bg-gradient-to-b from-brand-50/80 via-white to-white'
const BAND_FROM_LG = 'lg:border-b lg:border-neutral-100 lg:bg-gradient-to-b lg:from-brand-50/80 lg:via-white lg:to-white'

export default function YearHero({ year, intro, contents, lead }: { year: number; intro: ReactNode; contents: ContentsEntry[]; lead?: ReactNode }) {
  return (
    <div className="flex flex-col lg:block">
      {/* From lg the band holding the year and the intro side by side; below lg its wrappers give way (`contents`) */}
      <div className={`contents lg:relative lg:block lg:overflow-hidden ${BAND_FROM_LG}`}>
        <Wash className="hidden lg:block" />
        <div className="contents lg:relative lg:mx-auto lg:grid lg:max-w-6xl lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-16 lg:px-4 lg:pb-14 lg:pt-14">
          {/* Below lg the h1's own band, tighter, with no kicker */}
          <div className={`relative order-1 overflow-hidden ${BAND} lg:static lg:order-none lg:overflow-visible lg:border-0 lg:bg-none`}>
            <Wash className="lg:hidden" />
            <div className="relative px-4 pb-5 pt-5 md:pb-10 md:pt-10 lg:p-0">
              <p className="hidden text-xs font-bold uppercase tracking-[0.3em] text-brand-700 lg:block">The year in review</p>
              <h1 className="font-bold text-neutral-900 lg:mt-4">
                {/* 22px under 375px wide, so the line doesn't break before "in" on a 360px phone */}
                <span className="block text-[1.375rem] leading-tight min-[375px]:text-2xl sm:text-3xl md:text-4xl">What mattered for humanity in</span>{' '}
                <span className="mt-1 block bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800 bg-clip-text pb-1 text-[5.5rem] leading-[0.95] tracking-tight text-transparent forced-colors:bg-none forced-colors:text-[CanvasText] sm:text-[7.5rem] md:text-[9rem] lg:pb-2 lg:text-[11rem]">
                  {year}
                </span>
              </h1>
              <div aria-hidden="true" className="mt-2 flex h-1.5 w-40 overflow-hidden rounded-full md:w-56 lg:mt-3">
                {ISSUE_LINKS.map(area => (
                  <span key={area.slug} className={`flex-1 ${getCategoryColor(area.slug).dotBg}`} />
                ))}
              </div>
            </div>
          </div>
          <div className="order-3 mt-12 px-4 md:mt-16 lg:order-none lg:mt-0 lg:px-0">
            {intro}
            {contents.length > 0 && (
              <nav aria-label="In this review" className="mt-8 lg:mt-6">
                <ul className="flex flex-wrap gap-1.5 sm:gap-2">
                  {contents.map(entry => (
                    <li key={entry.id}>
                      <a
                        href={`#${entry.id}`}
                        className={`inline-flex min-h-8 items-center gap-1.5 rounded-full border border-neutral-200 bg-white/80 px-3 text-[13px] text-neutral-700 sm:min-h-9 sm:gap-2 sm:px-3.5 sm:text-sm shadow-sm transition-colors hover:border-neutral-300 hover:bg-white hover:text-neutral-900 ${FOCUS_RING}`}
                      >
                        {entry.dotClass && <span aria-hidden="true" className={`h-2 w-2 rounded-full ${entry.dotClass}`} />}
                        {entry.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </nav>
            )}
          </div>
        </div>
      </div>
      {lead && <div className="order-2">{lead}</div>}
    </div>
  )
}
