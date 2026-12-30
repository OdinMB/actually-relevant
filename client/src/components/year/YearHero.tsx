import type { ReactNode } from 'react'
import { ISSUE_LINKS } from '../../layouts/public/navLinks'
import { getCategoryColor, hexToRgba } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'

/*
 * The year in review's opening (`.context/public-website.md`, "Year in review"): a kicker, the h1 with
 * the year as display type in the brand gradient, the topics' color strip, the intro, and once the
 * stories are in, a contents row linking each section on the page. Still: nothing in it animates, since
 * the static HTML shows it before the app starts and an entrance would replay then.
 */

/** A section of the page the contents row links: its element id and its label. */
export interface ContentsEntry {
  id: string
  label: string
  /** The dot's color class, for an issue area */
  dotClass?: string
}

export default function YearHero({ year, intro, contents }: { year: number; intro: ReactNode; contents: ContentsEntry[] }) {
  return (
    <div className="relative overflow-hidden border-b border-neutral-100 bg-gradient-to-b from-brand-50/80 via-white to-white">
      {/* A soft wash of the topics' colors behind the type */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 select-none">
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

      {/* Centered on phones and tablets; from lg the year stands on the left and the intro beside it */}
      <div className="relative mx-auto max-w-4xl px-4 pb-12 pt-10 text-center md:pb-16 md:pt-16 lg:grid lg:max-w-6xl lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center lg:gap-16 lg:pb-14 lg:pt-14 lg:text-left">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-brand-700">The year in review</p>
          <h1 className="mt-4 font-bold text-neutral-900">
            <span className="block text-2xl leading-tight sm:text-3xl md:text-4xl">What mattered for humanity in</span>{' '}
            <span className="mt-1 block bg-gradient-to-r from-brand-500 via-brand-600 to-brand-800 bg-clip-text pb-2 text-[6.5rem] leading-[0.95] tracking-tight text-transparent forced-colors:bg-none forced-colors:text-[CanvasText] sm:text-[8.5rem] md:text-[11rem]">
              {year}
            </span>
          </h1>
          <div aria-hidden="true" className="mx-auto mb-8 mt-3 flex h-1.5 w-40 overflow-hidden rounded-full md:w-56 lg:mx-0 lg:mb-0">
            {ISSUE_LINKS.map(area => (
              <span key={area.slug} className={`flex-1 ${getCategoryColor(area.slug).dotBg}`} />
            ))}
          </div>
        </div>
        <div>
          {intro}
          {contents.length > 0 && (
            <nav aria-label="In this review" className="mt-8 lg:mt-6">
              <ul className="flex flex-wrap justify-center gap-1.5 sm:gap-2 lg:justify-start">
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
  )
}
