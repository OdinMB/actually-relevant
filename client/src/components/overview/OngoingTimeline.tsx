import { useId } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStoryTimeline, PublicTimelineRow } from '@shared/types'
import { FOCUS_RING } from '../../lib/control-classes'
import { getHeadline } from '../../lib/title-label'
import AiBadge from '../ai/AiBadge'
import { monthYear, moreStories, newerStories, roleKindName, storyCount } from './overviewCopy'

/*
 * "Part of an ongoing story" on a story's page as a compact timeline (`.context/public-website.md`,
 * "Ongoing stories"; the owner's pick of 2026-12-02, proposal `2026-12-02_cards-timelines-sources.md`,
 * topic 2, Option A), in place of the plain callout. The rows are the server's (`overviewCompact.ts`):
 * where the development began, the latest two turns before this story, and this story, oldest first,
 * with the stories left out between counted. On a phone the older of the two turns is left out too and
 * counted with them. No AI label beyond the badge the development's title already carried (the owner,
 * 2026-12-02); `data-ai-generated` marks the title and the rows.
 */

const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' })
const DAY_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const yearOf = (iso: string) => new Date(iso).getUTCFullYear()

/** "Oct 4", with the year when it is not this story's. */
const rowDay = (iso: string, storyYear: number) => (yearOf(iso) === storyYear ? SHORT_DAY : DAY_YEAR).format(new Date(iso))

const asStory = (row: PublicTimelineRow) => ({ title: row.title, titleLabel: row.titleLabel, sourceTitle: row.title })

const ongoingPath = (slug: string) => `/ongoing/${encodeURIComponent(slug)}`

/** A row's mark on the line: this story's larger, in the brand color; a turning point's, or the first story's, filled in the area's color. */
function Mark({ row, accent }: { row: PublicTimelineRow; accent: string }) {
  if (row.current) return <span aria-hidden="true" className="absolute -left-[9px] top-1 h-4 w-4 rounded-full border-2 border-white bg-brand-700" />
  const filled = row.began || row.role === 'turning_point'
  return (
    <span
      aria-hidden="true"
      className={`absolute -left-[7px] top-1.5 h-3 w-3 rounded-full border-2 ${filled ? '' : 'border-neutral-300 bg-white'}`}
      style={filled ? { backgroundColor: accent, borderColor: accent } : undefined}
    />
  )
}

function Row({ row, accent, storyYear, className = '' }: { row: PublicTimelineRow; accent: string; storyYear: number; className?: string }) {
  const kind = roleKindName(row)
  return (
    <li className={`relative flex gap-3 py-1.5 pl-5 text-sm leading-snug ${className}`.trim()}>
      <Mark row={row} accent={accent} />
      <time dateTime={row.datePublished} className="w-12 shrink-0 text-neutral-500 sm:w-14">
        {rowDay(row.datePublished, storyYear)}
      </time>
      {row.current ? (
        <span className="font-semibold text-brand-700" aria-current="page">
          This story
        </span>
      ) : (
        <span className="min-w-0">
          {kind && <span className="mr-2 text-xs font-bold uppercase tracking-wider text-neutral-600">{kind}</span>}
          <Link
            to={`/stories/${encodeURIComponent(row.slug)}`}
            className={`rounded text-neutral-900 underline decoration-neutral-300 underline-offset-4 hover:text-brand-800 hover:decoration-current ${FOCUS_RING}`}
          >
            {getHeadline(asStory(row))}
          </Link>
        </span>
      )}
    </li>
  )
}

/** A line of the list that counts stories it does not show. */
function CountRow({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <li className={`py-1.5 pl-5 text-sm italic text-neutral-500 sm:pl-[5.25rem] ${className}`.trim()}>… {children}</li>
}

export function OngoingTimeline({ timeline, accent, className = '' }: { timeline: PublicStoryTimeline; accent: string; className?: string }) {
  const headingId = useId()
  const { overview, rows, hidden, later } = timeline
  const first = rows[0]
  const began = first && first.began && !first.current ? first : null
  const recent = rows.filter(r => !r.began && !r.current)
  const current = rows.find(r => r.current)
  // A phone shows one turn: the older one joins the stories counted
  const phoneDrop = recent.length >= 2 ? recent[0] : null
  const phoneHidden = hidden + (phoneDrop ? 1 : 0)
  const storyYear = current ? yearOf(current.datePublished) : new Date().getUTCFullYear()
  return (
    <section
      aria-labelledby={headingId}
      data-ai-generated="overview"
      data-testid="ongoing-timeline"
      style={{ borderLeftColor: accent }}
      className={`rounded-lg border border-l-4 border-neutral-200 bg-neutral-50 px-4 py-3 md:px-5 md:py-4 ${className}`.trim()}
    >
      <p className="text-xs font-bold uppercase tracking-widest text-neutral-500">Part of an ongoing story</p>
      {/* Not a link: "See the full timeline" below is the one link to the ongoing story's page */}
      <h2 id={headingId} className="mt-1 text-lg font-semibold leading-snug text-neutral-900">
        <AiBadge className="mr-1.5 align-middle" /> {overview.title}
      </h2>
      <p className="mt-0.5 text-sm text-neutral-500">
        {storyCount(overview.stories)} since {monthYear(overview.since)}
      </p>
      <ol className="ml-1.5 mt-3 border-l-2 border-neutral-200" data-ai-generated="entries" aria-label="Timeline excerpt">
        {began && <Row row={began} accent={accent} storyYear={storyYear} />}
        {began && phoneHidden > 0 && (
          <CountRow className={hidden === 0 ? 'sm:hidden' : ''}>
            <span className="sm:hidden">{moreStories(phoneHidden)}</span>
            {hidden > 0 && <span className="max-sm:hidden">{moreStories(hidden)}</span>}
          </CountRow>
        )}
        {recent.map(row => (
          <Row key={row.slug} row={row} accent={accent} storyYear={storyYear} className={row === phoneDrop ? 'max-sm:hidden' : ''} />
        ))}
        {current && <Row row={current} accent={accent} storyYear={storyYear} />}
        {later > 0 && <CountRow>{newerStories(later)}</CountRow>}
      </ol>
      <Link
        to={ongoingPath(overview.slug)}
        className={`group mt-2 inline-flex min-h-6 items-center gap-1 rounded text-sm font-semibold text-brand-700 hover:text-brand-800 ${FOCUS_RING}`}
      >
        See the full timeline
        <span aria-hidden="true" className="motion-safe:transition-transform motion-safe:group-hover:translate-x-0.5">
          &rarr;
        </span>
      </Link>
    </section>
  )
}
