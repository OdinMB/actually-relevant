import type { CSSProperties, ReactNode } from 'react'
import { useReveal } from '../../hooks/useReveal'
import { runCountUp } from '../../lib/countUp'

/*
 * The year in review's entrances (`.context/public-website.md`, "Year in review", "Motion"): a block that
 * fades and rises in as it scrolls into view, and a figure that counts up. Both render their content in
 * full; only `useReveal` hides an element, and only one below the screen, after JavaScript has run.
 */

type RevealTag = 'div' | 'li' | 'ol' | 'figure'

/** A block that plays its entrance as it scrolls into view; `delay` staggers it after its neighbors (ms). */
export function Reveal({
  as = 'div',
  delay = 0,
  className,
  style,
  ariaHidden,
  children,
}: {
  as?: RevealTag
  delay?: number
  className?: string
  style?: CSSProperties
  /** Hidden from screen readers (a drawing whose numbers a hidden table gives) */
  ariaHidden?: boolean
  children?: ReactNode
}) {
  const ref = useReveal<HTMLDivElement>()
  const Tag = as as 'div'
  const delayStyle = delay ? ({ '--reveal-delay': `${delay}ms` } as CSSProperties) : undefined
  return (
    <Tag ref={ref} className={className} style={delayStyle || style ? { ...style, ...delayStyle } : undefined} aria-hidden={ariaHidden ? 'true' : undefined}>
      {children}
    </Tag>
  )
}

/**
 * A figure that counts from 0 to `value` as it scrolls into view, in `format`. The counting digits are
 * hidden from screen readers, which read the value from a visually hidden copy; without the entrance
 * (on screen at the start, reduced motion, no JavaScript) the digits are the value.
 */
export function CountUp({ value, format, className }: { value: number; format: (n: number) => string; className?: string }) {
  const ref = useReveal<HTMLSpanElement>(element => {
    const digits = element.querySelector('[data-count]')
    if (digits) runCountUp(digits, value, format)
  })
  // inline-block: an inline box takes no transform, and the entrance rises
  return (
    <span ref={ref} className={`inline-block ${className ?? ''}`.trim()}>
      <span data-count="" aria-hidden="true" className="tabular-nums">
        {format(value)}
      </span>
      <span className="sr-only">{format(value)}</span>
    </span>
  )
}
