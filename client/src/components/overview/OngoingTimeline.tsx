import { Fragment, useId } from 'react'
import { Link } from 'react-router-dom'
import type { OverviewActivity, PublicStoryTimeline, PublicTimelineRow } from '@shared/types'
import { FOCUS_RING } from '../../lib/control-classes'
import { getHeadline } from '../../lib/title-label'
import { SITE_LOCALE } from '../../siteProfile'
import AiText from '../ai/AiText'
import { ActivityStrip } from './ActivityStrip'
import { OngoingTitleLink } from './OngoingTitle'
import { monthYear, moreStories, newerStories, roleKindName, storyCount } from './overviewCopy'

/*
 * "Part of an ongoing story" on a story's page as a compact timeline (`.context/public-website.md`,
 * "Ongoing stories"; the owner's pick of 2026-12-02, proposal `2026-12-02_cards-timelines-sources.md`,
 * topic 2, Option A, with the strip of the owner's S2 of 2026-12-03), in place of the plain callout:
 * the development's title as the link to its page, its six-month strip with this story ringed, then
 * the rows. The rows are the server's (`overviewCompact.ts`): where the development began, the latest
 * turns before this story (two on the newest story, else one), this story, then the next turn after it
 * and the latest story (the owner's "Before and after, latest always" of 2026-12-04), oldest first,
 * with the stories left out between counted. On a phone the older of two turns before, and the next
 * turn after, are left out too and counted with them. No AI label
 * beyond the badge the development's title already carries (the owner, 2026-12-02); `data-ai-generated`
 * marks the box, the title and the rows.
 */

/** The brand's text shade: the title's arrow, as this story's mark. */
const BRAND_TEXT = '#b01a6a'

const SHORT_DAY = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', day: 'numeric', timeZone: 'UTC' })
const DAY_YEAR = new Intl.DateTimeFormat(SITE_LOCALE, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
const yearOf = (iso: string) => new Date(iso).getUTCFullYear()

/** "Oct 4", with the year when it is not this story's. */
const rowDay = (iso: string, storyYear: number) => (yearOf(iso) === storyYear ? SHORT_DAY : DAY_YEAR).format(new Date(iso))

const asStory = (row: PublicTimelineRow) => ({ title: row.title, titleLabel: row.titleLabel, sourceTitle: row.title })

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

export function OngoingTimeline({
  timeline,
  accent,
  activity,
  markDate = null,
  className = '',
}: {
  timeline: PublicStoryTimeline
  accent: string
  /** The development's activity (the story's `overview.activity`): the strip, this story ringed. */
  activity?: OverviewActivity
  /** This story's `datePublished`. */
  markDate?: string | null
  className?: string
}) {
  const headingId = useId()
  const { overview, rows, hidden, later, after } = timeline
  // A phone shows the latest story after this one, not the next turn too
  const afterPhoneDrop = after && after.length >= 2 ? after[0]! : null
  const first = rows[0]
  const began = first && first.began && !first.current ? first : null
  const recent = rows.filter(r => !r.began && !r.current)
  const current = rows.find(r => r.current)
  // A phone shows one turn: the older one joins the stories counted
  const phoneDrop = recent.length >= 2 ? recent[0] : null
  const phoneHidden = hidden + (phoneDrop ? 1 : 0)
  const storyYear = current ? yearOf(current.datePublished) : new Date().getUTCFullYear()
  return (
    <AiText
      as="section"
      aria-labelledby={headingId}
      field="overview"
      data-testid="ongoing-timeline"
      style={{ borderLeftColor: accent }}
      className={`rounded-lg border border-l-4 border-neutral-200 bg-neutral-50 px-4 py-3 md:px-5 md:py-4 ${className}`.trim()}
    >
      <p className="text-xs font-bold uppercase tracking-widest text-neutral-500">Part of an ongoing story</p>
      {/* The title is the one link to the ongoing story's page, as on /ongoing */}
      <h2 id={headingId} className="mt-1 text-lg font-semibold leading-snug text-neutral-900">
        <OngoingTitleLink slug={overview.slug} title={overview.title} arrowColor={BRAND_TEXT} className="hover:text-brand-800" />
      </h2>
      <p className="mt-0.5 text-sm text-neutral-500">
        {storyCount(overview.stories)} since {monthYear(overview.since)}
      </p>
      {activity && <ActivityStrip activity={activity} color={accent} height={20} dot={8} labels markDate={markDate} className="mt-3 max-w-xl" />}
      <AiText as="ol" className="ml-1.5 mt-3 border-l-2 border-neutral-200" field="entries" aria-label="Timeline excerpt">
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
        {after
          ? after.map(row => {
              const dropped = row === afterPhoneDrop
              // On a phone the next turn joins the stories counted before the latest
              const phoneSkipped = row.skipped + (afterPhoneDrop && !dropped ? afterPhoneDrop.skipped + 1 : 0)
              return (
                <Fragment key={row.slug}>
                  {phoneSkipped > 0 && (
                    <CountRow className={`${row.skipped === 0 ? 'sm:hidden' : ''} ${dropped ? 'max-sm:hidden' : ''}`.trim()}>
                      {!dropped && <span className="sm:hidden">{moreStories(phoneSkipped)}</span>}
                      {row.skipped > 0 && <span className="max-sm:hidden">{moreStories(row.skipped)}</span>}
                    </CountRow>
                  )}
                  <Row row={row} accent={accent} storyYear={storyYear} className={dropped ? 'max-sm:hidden' : ''} />
                </Fragment>
              )
            })
          : // An answer of before 2026-12-04 has no `after`: the newer stories counted
            later > 0 && <CountRow>{newerStories(later)}</CountRow>}
      </AiText>
    </AiText>
  )
}
