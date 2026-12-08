import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicOverviewListItem } from '@shared/types'
import type { CategoryColor } from '../../lib/category-colors'
import { FOCUS_RING } from '../../lib/control-classes'
import type { IssueOngoingBlock as Block } from '../../lib/ongoing-blocks'
import AiText from '../ai/AiText'
import { ActivityStrip, MonthAxis } from './ActivityStrip'
import { LatestStoryLine } from './LatestStoryLine'
import { ongoingPath, OngoingTitleText } from './OngoingTitle'

const ROW = 'md:grid-cols-[15rem_minmax(0,1fr)]'

function Row({ overview, color }: { overview: PublicOverviewListItem; color: CategoryColor }) {
  const quiet = overview.status !== 'open'
  const latest = overview.recent[0]
  return (
    <li className={`grid gap-x-6 gap-y-1.5 border-t border-neutral-100 py-3 md:items-center ${ROW}`}>
      <Link to={ongoingPath(overview.slug)} className={`group block min-w-0 rounded ${FOCUS_RING}`}>
        <OngoingTitleText
          title={overview.title}
          className={`block font-nexa text-[15px] font-bold leading-snug underline-offset-4 group-hover:underline ${quiet ? 'text-neutral-600' : 'text-neutral-900'}`}
        />
      </Link>
      <div className="min-w-0">
        <ActivityStrip activity={overview.activity} color={color.hex} dot={8} grey={quiet} />
        {latest && <LatestStoryLine story={latest} layout="inline" className="mt-1.5 truncate" />}
      </div>
    </li>
  )
}

/**
 * "Ongoing in <Issue>" on an issue page's first page (`.context/public-website.md`, "Issue pages"; the
 * owner's I4 of 2026-12-03): its open developments, each with its six-month strip and its latest story
 * (no "N stories · latest <day>" line since the owner's word of 2026-12-04: the strip shows the count
 * and the latest story line the day), up to six, then "+ N more, K of them quiet", which opens the rest, the quiet ones in
 * grey. With none open, the newest quiet one under a line that says so. `data-ai-generated="overview"`
 * marks it: the titles are AI-written.
 */
export function IssueOngoingBlock({ block, issueName, color, className = '' }: { block: Block; issueName: string; color: CategoryColor; className?: string }) {
  const headingId = useId()
  const foldId = useId()
  const [expanded, setExpanded] = useState(false)
  return (
    <AiText
      as="aside"
      aria-labelledby={headingId}
      field="overview"
      className={`rounded-r-lg border border-l-4 border-neutral-200 bg-white px-5 pb-3 pt-4 ${className}`.trim()}
      style={{ borderLeftColor: color.hex }}
    >
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 id={headingId} className="text-xs font-bold uppercase tracking-wider text-neutral-500">
          {/* A phone shows "Ongoing" and "All" so the row stays one line; the names stay whole (the owner, 2026-12-04) */}
          Ongoing<span className="sr-only sm:not-sr-only"> in {issueName}</span>
        </h2>
        <Link
          to="/ongoing"
          className={`inline-flex min-h-6 items-center gap-1 whitespace-nowrap rounded text-xs font-semibold text-brand-700 hover:text-brand-800 ${FOCUS_RING}`}
        >
          <span>
            All<span className="sr-only sm:not-sr-only"> ongoing stories</span>
          </span>{' '}
          <span aria-hidden="true">&rarr;</span>
        </Link>
      </div>
      {!block.open && <p className="mb-2 text-xs text-neutral-500">Nothing in this issue is developing right now. The last one we followed:</p>}
      <div className={`hidden gap-x-6 pb-1 text-[10px] uppercase tracking-wider text-neutral-500 md:grid ${ROW}`}>
        <span />
        <MonthAxis />
      </div>
      <ul>
        {block.visible.map(o => (
          <Row key={o.slug} overview={o} color={color} />
        ))}
      </ul>
      {block.folded.length > 0 && (
        <>
          <ul id={foldId} hidden={!expanded}>
            {block.folded.map(o => (
              <Row key={o.slug} overview={o} color={color} />
            ))}
          </ul>
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={foldId}
            onClick={() => setExpanded(e => !e)}
            className={`block w-full border-t border-neutral-100 pt-2.5 text-left text-xs font-semibold text-neutral-600 hover:text-brand-800 ${FOCUS_RING} rounded`}
          >
            {expanded ? (
              'Show fewer'
            ) : (
              <>
                + {block.folded.length} more{block.quietFolded > 0 && `, ${block.quietFolded} of them quiet`}
              </>
            )}
          </button>
        </>
      )}
    </AiText>
  )
}
