import { createElement, type ComponentPropsWithoutRef, type ElementType, type ReactNode } from 'react'
import AiBadge from './AiBadge'

/*
 * AI-written text on a public page, marked for machines (`.context/ai-transparency.md`, "Machine-readable
 * markers"): the one place `data-ai-generated` is written. The element carries the API field name(s) its
 * text comes from, and `badge` leads the text with the "AI" badge. Which places show a badge is the
 * transparency record's call, not this component's.
 */

interface OwnProps<E extends ElementType> {
  /** The element or component that holds the text; a `span` by default. */
  as?: E
  /**
   * The API field the text comes from, several space-separated (`"quote quoteAttribution"`). Required, so
   * every use names one; `undefined` leaves the element unmarked, for text that is not AI-written.
   */
  field: string | undefined
  /** Leads the text with the "AI" badge (announced "AI-generated") and a space. */
  badge?: boolean
  /** The badge's spacing and alignment beside this text. */
  badgeClassName?: string
  children?: ReactNode
}

export type AiTextProps<E extends ElementType> = OwnProps<E> & Omit<ComponentPropsWithoutRef<E>, keyof OwnProps<E>>

const OWN_PROPS = new Set(['as', 'badge', 'badgeClassName', 'children'])

export default function AiText<E extends ElementType = 'span'>(props: AiTextProps<E>) {
  const { as, badge = false, badgeClassName, children } = props
  // The marker takes `field`'s place among the rest, so the attributes come out in the order the caller writes them
  const elementProps: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(props)) {
    if (key === 'field') elementProps['data-ai-generated'] = value
    else if (!OWN_PROPS.has(key)) elementProps[key] = value
  }
  elementProps.children = badge ? (
    <>
      <AiBadge className={badgeClassName} /> {children}
    </>
  ) : (
    children
  )
  return createElement(as ?? 'span', elementProps)
}
