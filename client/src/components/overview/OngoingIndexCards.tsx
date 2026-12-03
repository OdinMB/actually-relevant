import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicOverviewListItem } from '@shared/types'
import { getCategoryColor, type CategoryColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'
import type { OngoingGroup } from '../../lib/ongoing-index'
import { newInWeeks } from '../../lib/ongoing-index'
import { markdownToPlainText } from '../../lib/plainText'
import { getHeadline } from '../../lib/title-label'
import { ActivityStrip } from './ActivityStrip'
import { LatestStoryLine } from './LatestStoryLine'
import { ongoingPath, OngoingTitleLink, OngoingTitleText } from './OngoingTitle'
import { cardMeta, newCount, newLine, roleKindName, shortDay } from './overviewCopy'

/*
 * The cards of `/ongoing` (`.context/public-website.md`, "Ongoing stories"; the owner's B3 of
 * 2026-12-03): the leaders of "Most active now", the area groups of "Also developing" and the "Gone
 * quiet" list. Each development takes its section's color; its title is the link to its page.
 * `data-ai-generated="overview"` marks each card, `title` each AI title and latest headline,
 * `summary` the leader's summary and `entries` its timeline rows.
 */

/** The color of a development: its section's. */
export const overviewColor = (o: Pick<PublicOverviewListItem, 'section'>): CategoryColor => getCategoryColor(o.section?.slug ?? 'general-news')

/** The leader's five timeline rows before its latest story, oldest first (from `sm` up). */
function TimelineRows({ overview, color }: { overview: PublicOverviewListItem; color: CategoryColor }) {
  const rows = overview.recent.slice(1, 6).reverse()
  if (rows.length === 0) return null
  return (
    <ol data-ai-generated="entries" aria-label="Recent stories" className="ml-1.5 mt-6 hidden border-l-2 border-neutral-300/70 sm:block">
      {rows.map(r => {
        const kind = roleKindName({ role: r.roleKind ? 'turning_point' : 'routine', roleKind: r.roleKind })
        return (
          <li key={r.slug} className="relative flex gap-3 py-1.5 pl-5 text-sm leading-snug">
            <span
              aria-hidden="true"
              className="absolute -left-[7px] top-2 h-3 w-3 rounded-full border-2"
              style={kind ? { backgroundColor: color.hex, borderColor: color.hex } : { backgroundColor: '#fff', borderColor: '#d4d4d4' }}
            />
            <time dateTime={r.datePublished} className="w-12 shrink-0 text-neutral-500">
              {shortDay(r.datePublished)}
            </time>
            <span className="min-w-0">
              {kind && <span className="mr-2 text-xs font-bold uppercase tracking-wider text-neutral-600">{kind}</span>}
              <Link
                to={`/stories/${encodeURIComponent(r.slug)}`}
                className={`rounded text-neutral-900 underline decoration-neutral-300 underline-offset-4 hover:text-brand-800 hover:decoration-current ${FOCUS_RING}`}
              >
                {getHeadline({ title: r.title, titleLabel: null, sourceTitle: r.title })}
              </Link>
            </span>
          </li>
        )
      })}
    </ol>
  )
}

/**
 * A "Most active now" card: the area, the title, "20 new in 6 weeks · 92 stories since May", the
 * labeled six-month strip and the latest story; the first (`big`) spans two columns and two rows, with
 * five timeline rows and the latest story's summary.
 */
export function ActiveCard({ overview, big, now }: { overview: PublicOverviewListItem; big: boolean; now: Date }) {
  const color = overviewColor(overview)
  const latest = overview.recent[0]
  return (
    <article
      data-ai-generated="overview"
      className={`relative flex flex-col rounded-lg border border-t-4 border-neutral-200 ${color.bgTint} ${big ? 'p-6 md:p-8 lg:col-span-2 lg:row-span-2' : 'p-5'}`}
      style={{ borderTopColor: color.hex }}
    >
      {overview.area && (
        <p className="text-xs font-bold uppercase tracking-widest" style={{ color: color.textHex }}>
          {overview.area.name}
        </p>
      )}
      <h3 className={`mt-2 font-bold leading-tight text-neutral-900 ${big ? 'text-3xl md:text-4xl' : 'text-xl'}`}>
        <OngoingTitleLink slug={overview.slug} title={overview.title} arrowColor={color.textHex} />
      </h3>
      <p className="mt-2 text-sm text-neutral-600">
        <strong style={{ color: color.textHex }}>{newCount(newInWeeks(overview.activity, now))}</strong> {newLine(overview)}
      </p>
      <ActivityStrip
        activity={overview.activity}
        color={color.hex}
        height={big ? 28 : 18}
        dot={big ? 10 : 7}
        labels
        now={now}
        className={`mt-4 ${big ? 'max-w-2xl' : ''}`.trim()}
      />
      {big && <TimelineRows overview={overview} color={color} />}
      {latest && (
        <div className="mt-auto pt-6">
          <LatestStoryLine story={latest} layout="stacked" headlineClassName={`font-nexa font-bold ${big ? 'text-xl' : 'text-base'}`} />
          {big && overview.latestSummary && (
            <p data-ai-generated="summary" className="mt-2 line-clamp-3 text-neutral-600">
              {markdownToPlainText(overview.latestSummary)}
            </p>
          )}
        </div>
      )}
    </article>
  )
}

/** Cards a phone shows of a group before its "N more" button. */
const PHONE_CARDS = 2
/** The tall cards of a group: its first row on a desktop. */
const TALL_CARDS = 3

/** A card of "Also developing": the first three tall, with a labeled strip and the latest story (on a phone only the first's). */
function DevelopmentCard({ overview, index, now }: { overview: PublicOverviewListItem; index: number; now: Date }) {
  const color = overviewColor(overview)
  const tall = index < TALL_CARDS
  const fresh = newInWeeks(overview.activity, now)
  const latest = overview.recent[0]
  return (
    <article
      data-ai-generated="overview"
      className={`relative flex h-full flex-col rounded-r-lg border border-l-4 border-neutral-200 bg-white px-4 transition-shadow hover:shadow-md ${tall ? 'py-4' : 'py-3.5'}`}
      style={{ borderLeftColor: color.hex }}
    >
      <h4 className={`font-nexa font-bold leading-snug text-neutral-900 ${tall ? 'text-[17px]' : 'text-base'}`}>
        <OngoingTitleLink slug={overview.slug} title={overview.title} arrowColor={color.textHex} />
      </h4>
      <p className="mt-1 truncate text-xs text-neutral-500">
        {cardMeta(overview)}
        {fresh > 0 && (
          <>
            {' · '}
            <span className="font-semibold" style={{ color: color.textHex }}>
              {newCount(fresh)}
            </span>
          </>
        )}
      </p>
      <ActivityStrip activity={overview.activity} color={color.hex} labels={tall} now={now} className="mt-3" />
      {tall && latest && (
        <div className={`mt-auto pt-4 ${index > 0 ? 'hidden sm:block' : ''}`.trim()}>
          <LatestStoryLine
            story={latest}
            layout="stacked"
            className="border-t border-neutral-100 pt-3"
            headlineClassName="line-clamp-2 text-[14px] font-semibold"
          />
        </div>
      )}
    </article>
  )
}

/**
 * One area of "Also developing": its heading (the sub-area, its section in grey), its cards, most
 * recently active first; a phone shows the first two and a "N more in <area>" button for the rest.
 */
export function DevelopmentGroup({ group, now }: { group: OngoingGroup; now: Date }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const first = group.overviews[0]
  const color = first ? overviewColor(first) : getCategoryColor('general-news')
  const name = group.area?.name ?? 'Other'
  const more = group.overviews.length - PHONE_CARDS
  return (
    <section>
      <h3
        className="mb-4 flex flex-wrap items-center gap-x-2 border-b pb-2 text-sm font-bold uppercase tracking-wider text-neutral-800"
        style={{ borderColor: color.hex }}
      >
        <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color.hex }} />
        {name}
        {group.area && group.section && group.section.slug !== group.area.slug && (
          <span className="font-normal normal-case tracking-normal text-neutral-500">{group.section.name}</span>
        )}
        <span className="ml-auto text-xs font-normal normal-case tracking-normal text-neutral-500">
          {group.overviews.length} {group.overviews.length === 1 ? 'development' : 'developments'}
        </span>
      </h3>
      <ul id={listId} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {group.overviews.map((o, i) => (
          <li key={o.slug} className={i >= PHONE_CARDS && !open ? 'hidden sm:block' : undefined}>
            <DevelopmentCard overview={o} index={i} now={now} />
          </li>
        ))}
      </ul>
      {more > 0 && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={listId}
          onClick={() => setOpen(o => !o)}
          className={`mt-3 flex w-full items-center justify-center gap-1 rounded-lg border border-neutral-200 py-2.5 text-sm font-semibold text-neutral-700 hover:bg-neutral-50 sm:hidden ${FOCUS_RING}`}
        >
          {open ? `Show fewer in ${name}` : `${more} more in ${name}`} <span aria-hidden="true">{open ? <>&uarr;</> : <>&darr;</>}</span>
        </button>
      )}
    </section>
  )
}

/** "Gone quiet": each development that is no longer open, its title linking its page, with its last story's day. */
export function GoneQuietList({ overviews }: { overviews: PublicOverviewListItem[] }) {
  return (
    <ul data-ai-generated="overview" className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
      {overviews.map(o => (
        <li key={o.slug} className="border-b border-neutral-100">
          <Link to={ongoingPath(o.slug)} className={`group flex items-baseline justify-between gap-3 rounded py-2.5 text-sm ${FOCUS_RING}`}>
            <OngoingTitleText title={o.title} className="text-neutral-700 group-hover:text-brand-800" />
            {o.lastEntryAt && <span className="shrink-0 text-xs text-neutral-500">{shortDay(o.lastEntryAt)}</span>}
          </Link>
        </li>
      ))}
    </ul>
  )
}
