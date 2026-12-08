import { Link } from 'react-router-dom'
import type { PublicOverviewLink, PublicStoryOverview } from '@shared/types'
import { FOCUS_RING } from '../../lib/control-classes'
import AiBadge from '../ai/AiBadge'
import AiText from '../ai/AiText'
import { ActivityStrip } from './ActivityStrip'
import { HOME_STRIP_DAYS } from './stripLayout'
import { OVERVIEW_TITLE_BADGE, storyCount } from './overviewCopy'

/*
 * The link from a story to the public ongoing story it belongs to (`.context/public-website.md`,
 * "Ongoing stories"): a chip on its cards and a callout card on its page, shown only while the API
 * names one (`overview` is null while the module is off). The ongoing story's title is AI-written,
 * so it carries the "AI" badge, and `data-ai-generated="overview"` marks it.
 */

const ongoingPath = (overview: PublicOverviewLink) => `/ongoing/${encodeURIComponent(overview.slug)}`

/** Three dots, fading: the mark of an ongoing story. */
export function Dots({ className = '' }: { className?: string }) {
  return (
    <span aria-hidden="true" className={`inline-flex gap-[3px] ${className}`.trim()}>
      {[1, 0.7, 0.4].map(opacity => (
        <span key={opacity} className="h-1 w-1 rounded-full bg-current" style={{ opacity }} />
      ))}
    </span>
  )
}

/**
 * The "Ongoing" tag in a story card's label row, after its topic label (the owner's pick of 2026-12-04,
 * mockup E): a small pill in the section's tint and text shade. `small` (column and compact cards) drops
 * the dots from md up so the label row stays one line there.
 */
export function OngoingTag({ color, small = false }: { color: { hex: string; textHex: string }; small?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-1.5 py-px text-[10px] font-bold tracking-wider"
      style={{ color: color.textHex, backgroundColor: `${color.hex}1a`, borderColor: `${color.hex}80` }}
    >
      <Dots className={small ? 'md:hidden' : ''} />
      ONGOING
    </span>
  )
}

/**
 * The foot of a story card in an ongoing story, below its intro (under the source line on a card
 * without one) (the owner's combination of 2026-12-04, mockups C and E):
 * - `slim` on every card but the featured one and the hero (E): a dashed rule, then one link, the
 *   ongoing story's title (up to two lines) and "N stories →" in the section's text shade;
 * - `full` on the featured card and the homepage hero (C): "Part of an ongoing story · N stories", the
 *   title as the link with its arrow, and the development's three-month strip with this story ringed.
 * No AI badge in either (the owner, 2026-12-04: the card's own badge covers it); the title is marked
 * `data-ai-generated="title"` and the foot `data-ai-generated="overview"`.
 */
export function OngoingFoot({
  overview,
  color,
  variant,
  markDate = null,
  className = '',
}: {
  overview: PublicStoryOverview | null | undefined
  color: { hex: string; textHex: string }
  variant: 'slim' | 'full'
  /** This story's `datePublished`: ringed on the full foot's strip. */
  markDate?: string | null
  className?: string
}) {
  if (!overview) return null
  if (variant === 'slim')
    return (
      <AiText
        as={Link}
        to={ongoingPath(overview)}
        field="overview"
        className={`group/foot flex items-baseline justify-between gap-3 rounded border-t border-dashed border-neutral-300 pt-2.5 ${FOCUS_RING} ${className}`.trim()}
      >
        <AiText field="title" className="line-clamp-2 text-[13px] font-semibold leading-snug text-neutral-900 group-hover/foot:underline underline-offset-4">
          {overview.title}
        </AiText>
        {overview.stories ? (
          <span className="shrink-0 whitespace-nowrap text-[11px] font-semibold" style={{ color: color.textHex }}>
            {storyCount(overview.stories)} <span aria-hidden="true">&rarr;</span>
          </span>
        ) : null}
      </AiText>
    )
  return (
    <AiText as="div" field="overview" className={`border-t border-neutral-200 pt-3 ${className}`.trim()}>
      <p className="text-[11px] font-bold uppercase tracking-wider text-neutral-500">
        Part of an ongoing story{overview.stories ? <> · {storyCount(overview.stories)}</> : null}
      </p>
      <Link to={ongoingPath(overview)} className={`group/foot mt-1 inline-block rounded text-[15px] font-semibold leading-snug text-neutral-900 ${FOCUS_RING}`}>
        <AiText field="title" className="underline-offset-4 group-hover/foot:underline">
          {overview.title}
        </AiText>
        <span aria-hidden="true" className="ml-1.5" style={{ color: color.textHex }}>
          &rarr;
        </span>
      </Link>
      {overview.activity && (
        <ActivityStrip
          activity={overview.activity}
          color={color.hex}
          days={HOME_STRIP_DAYS}
          height={16}
          dot={7}
          labels
          markDate={markDate}
          className="mt-2.5 max-w-sm"
        />
      )}
    </AiText>
  )
}

/**
 * Under a story page's header, a callout card that is one link to the ongoing story: the eyebrow
 * "Part of an ongoing story", the AI title behind its badge, "See the timeline" (until 2026-11-28 "…
 * and where things stand", which waits for the stands to switch on) and an arrow that nudges right on
 * hover or keyboard focus (not with reduced motion). Its name is its visible text, the eyebrow first
 * (WCAG 2.5.3); the arrow is decorative. `accent`, the
 * story's issue color, draws the bar on its left edge. Hover darkens the border, not the fill: the
 * eyebrow's neutral-500 is 4.5:1 on the neutral-50 fill and would fall below it on neutral-100.
 */
export function OngoingCallout({ overview, accent, className = '' }: { overview: PublicOverviewLink | null | undefined; accent: string; className?: string }) {
  if (!overview) return null
  return (
    <AiText
      as={Link}
      to={ongoingPath(overview)}
      field="overview"
      style={{ borderLeftColor: accent }}
      className={`group flex items-center gap-4 rounded-lg border border-l-4 border-neutral-200 bg-neutral-50 px-4 py-3 transition hover:border-neutral-300 hover:shadow-sm md:px-5 md:py-4 ${FOCUS_RING} ${className}`.trim()}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold uppercase tracking-widest text-neutral-500">Part of an ongoing story</span>{' '}
        {/* Inline, not flex: a wrapped title flows back under the badge instead of indenting */}
        <span className="mt-1 block text-lg font-semibold leading-snug text-neutral-900 group-hover:text-brand-800">
          {OVERVIEW_TITLE_BADGE && <AiBadge className="mr-1.5 align-middle" />} {overview.title}
        </span>{' '}
        <span className="mt-1 block text-sm text-brand-700">See the timeline</span>
      </span>
      <span
        aria-hidden="true"
        className="shrink-0 text-xl text-brand-700 motion-safe:transition-transform motion-safe:group-hover:translate-x-1 motion-safe:group-focus-visible:translate-x-1"
      >
        &rarr;
      </span>
    </AiText>
  )
}
