import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStorySources } from '@shared/types'
import { FOCUS_RING } from '../../lib/control-classes'
import { Tooltip } from '../ui/Tooltip'
import { SourceIcon } from './SourceIcon'

const plural = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`

/** "+3 sources", the compact cards' text (no icons). */
export const moreSourcesText = (sources: PublicStorySources) => `+${plural(sources.count, 'source')}`

/** "+2 other sources", the text after the icons for the outlets not shown as one. */
export const otherSourcesText = (n: number) => `+${n} other ${n === 1 ? 'source' : 'sources'}`

/** The icons a card always shows before it may fold the rest into text. */
export const KEEP_ICONS = 3
/** One framed 16 px icon and the gap after it, in px. */
export const ICON_PX = 20
/** A character of the source line's text, on average, in px (Roboto at 12 to 14 px). */
export const CHAR_PX = 6.5

export type PublicOutlet = PublicStorySources['outlets'][number]

/**
 * What the row shows (the owner, 2026-12-04): on cards with icons, an icon for every outlet, the
 * last ones folded into "+N other sources" only when that text is actually narrower than the icons it
 * replaces (so 4 or 5 outlets show as icons, and a long tail folds). Outlets the API does not name (a
 * summary stored before every outlet was kept) always fold. Compact cards show the count alone.
 */
export function sourcesPlan(sources: PublicStorySources, icons: boolean): { shown: PublicOutlet[]; text: string | null } {
  if (!icons) return { shown: [], text: moreSourcesText(sources) }
  const known = sources.outlets
  const unnamed = Math.max(0, sources.count - known.length)
  const tail = Math.max(0, known.length - KEEP_ICONS)
  if (unnamed > 0) return { shown: known.slice(0, KEEP_ICONS), text: otherSourcesText(tail + unnamed) }
  if (tail > 0 && otherSourcesText(tail).length * CHAR_PX < tail * ICON_PX) return { shown: known.slice(0, KEEP_ICONS), text: otherSourcesText(tail) }
  return { shown: known, text: null }
}

/** The link's name: the visible text first when there is one (WCAG 2.5.3), then the outlets it stands for. */
export function moreSourcesName(sources: PublicStorySources, text: string | null = moreSourcesText(sources)): string {
  const names = sources.outlets.map(o => o.name)
  const rest = sources.count - names.length
  const list = `${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`
  return text ? `${text}: ${list}, see the list` : `${plural(sources.count, 'more source')}: ${list}, see the list`
}

/** The "·" with its gaps on either side, in px: what the group needs beyond the link to sit inline. */
const SEPARATOR_PX = 16

/**
 * Whether the group fits on the source line's first line: the outlet and date, the separator and the
 * link side by side within the row. Measured from widths that do not depend on where the group sits,
 * so the answer never flips back and forth.
 */
export function fitsInline(row: number, first: number, link: number): boolean {
  return row === 0 || first + SEPARATOR_PX + link <= row
}

/**
 * A researched story's outside sources on its card (`.context/public-website.md`, "Sources on story
 * cards"), after the source line's date: on large cards an icon per outlet, the tail folded into
 * "+N other sources" only where that is narrower (`sourcesPlan`); on compact cards the count alone.
 * Shown only when the API serves `sources` (at least two
 * outside outlets besides the original). One link to the story's Sources list, named by its text
 * and the outlets; as in the story page's header, the icons are decorative and no focus stops, and
 * hovering one names its outlet. Icons come from our own API, never the outlet's site.
 *
 * Every item of the row is centered on the same line (`items-center`). When the group does not fit
 * beside the outlet and date it takes a line of its own, without the separator, rather than wrapping
 * with a "·" at the start of a line (`fitsInline`, re-measured as the card resizes).
 */
export function CardSources({ slug, sources, icons }: { slug: string | null; sources: PublicStorySources | null | undefined; icons: boolean }) {
  const groupRef = useRef<HTMLSpanElement>(null)
  const linkRef = useRef<HTMLAnchorElement>(null)
  const [inline, setInline] = useState(true)

  useLayoutEffect(() => {
    const group = groupRef.current
    const row = group?.parentElement
    const first = row?.firstElementChild
    if (!group || !row || !first || first === group || typeof ResizeObserver === 'undefined') return
    const measure = () =>
      setInline(fitsInline(row.getBoundingClientRect().width, first.getBoundingClientRect().width, linkRef.current?.getBoundingClientRect().width ?? 0))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(row)
    return () => observer.disconnect()
  }, [sources, icons])

  if (!sources || !slug) return null
  const { shown, text } = sourcesPlan(sources, icons)
  return (
    <span ref={groupRef} data-inline={inline} className={inline ? 'inline-flex items-center gap-x-1' : 'flex basis-full items-center'}>
      {inline && <span aria-hidden="true">·</span>}
      <Link
        ref={linkRef}
        to={`/stories/${encodeURIComponent(slug)}#sources`}
        aria-label={moreSourcesName(sources, text)}
        data-testid="card-sources"
        className={`inline-flex items-center gap-1.5 rounded text-neutral-600 hover:text-neutral-800 transition-colors ${FOCUS_RING}`}
      >
        {shown.length > 0 && (
          <span aria-hidden="true" className="inline-flex items-center gap-1 [@media(hover:none)]:[&_[role=tooltip]]:hidden">
            {shown.map(outlet => (
              <Tooltip key={`${outlet.host ?? ''}|${outlet.name}`} content={outlet.name}>
                {() => <SourceIcon source={{ origin: 'source', host: outlet.host, outlet: outlet.name }} framed />}
              </Tooltip>
            ))}
          </span>
        )}
        {text && <span className="whitespace-nowrap">{text}</span>}
      </Link>
    </span>
  )
}
