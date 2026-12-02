import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicStorySources } from '@shared/types'
import { FOCUS_RING } from '../../lib/control-classes'
import { Tooltip } from '../ui/Tooltip'
import { SourceIcon } from './SourceIcon'

/** "+3 sources", the visible text, which the link's name starts with (WCAG 2.5.3). */
export const moreSourcesText = (sources: PublicStorySources) => `+${sources.count} ${sources.count === 1 ? 'source' : 'sources'}`

/** The link's name: the visible text, then the outlets it stands for. */
export function moreSourcesName(sources: PublicStorySources): string {
  const names = sources.outlets.map(o => o.name)
  const rest = sources.count - names.length
  return `${moreSourcesText(sources)}: ${names.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}, see the list`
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
 * cards"), after the source line's date: on large cards the first three outlets' icons, then "+N
 * sources"; on compact cards the count alone. Shown only when the API serves `sources` (at least two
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
  return (
    <span ref={groupRef} data-inline={inline} className={inline ? 'inline-flex items-center gap-x-1' : 'flex basis-full items-center'}>
      {inline && <span aria-hidden="true">·</span>}
      <Link
        ref={linkRef}
        to={`/stories/${encodeURIComponent(slug)}#sources`}
        aria-label={moreSourcesName(sources)}
        data-testid="card-sources"
        className={`inline-flex items-center gap-1.5 rounded text-neutral-600 hover:text-neutral-800 transition-colors ${FOCUS_RING}`}
      >
        {icons && (
          <span aria-hidden="true" className="inline-flex items-center gap-1 [@media(hover:none)]:[&_[role=tooltip]]:hidden">
            {sources.outlets.map(outlet => (
              <Tooltip key={`${outlet.host ?? ''}|${outlet.name}`} content={outlet.name}>
                {() => <SourceIcon source={{ origin: 'source', host: outlet.host, outlet: outlet.name }} framed />}
              </Tooltip>
            ))}
          </span>
        )}
        <span className="whitespace-nowrap">{moreSourcesText(sources)}</span>
      </Link>
    </span>
  )
}
