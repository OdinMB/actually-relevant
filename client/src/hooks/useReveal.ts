import { useEffect, useRef, type RefObject } from 'react'
import { isPrerendering } from '../lib/renderComplete'

/*
 * Scroll-in entrances (`.context/public-website.md`, "Year in review", "Motion"). The element's
 * `data-reveal` attribute, which the stylesheet's reveal rules read, is set here on the DOM and never
 * rendered by React, so the static HTML and the first render carry none and show everything:
 *
 * - no attribute: shown as rendered, never animated;
 * - `armed`: hidden (opacity and transform only, so the layout never moves) until it scrolls into view;
 * - `shown`: it has scrolled into view and plays its entrance.
 */

/** How far into the screen an element must come before it plays: a little, so it is seen arriving. */
const REVEAL_MARGIN = '0px 0px -8% 0px'

function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Whether an element should wait to play its entrance: only one below the screen when the page starts,
 * only where the browser can say when it arrives, never while the build's prerenderer takes the snapshot
 * (the static HTML must show everything) and never for a reader who asks for less motion.
 */
export function shouldArm(element: Element): boolean {
  if (isPrerendering() || typeof IntersectionObserver === 'undefined' || prefersReducedMotion()) return false
  return element.getBoundingClientRect().top > window.innerHeight
}

/**
 * The ref for an element to reveal as it scrolls into view. An element already on or above the screen
 * when it mounts is left alone: nothing a reader can see is ever hidden. `onShow` runs when an armed
 * element arrives (a count-up starts there); never for one left alone.
 */
export function useReveal<T extends HTMLElement>(onShow?: (element: T) => void): RefObject<T> {
  const ref = useRef<T>(null)
  const onShowRef = useRef(onShow)
  useEffect(() => {
    onShowRef.current = onShow
  })

  useEffect(() => {
    const element = ref.current
    if (!element || !shouldArm(element)) return
    element.dataset.reveal = 'armed'
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        observer.disconnect()
        element.dataset.reveal = 'shown'
        onShowRef.current?.(element)
      },
      { rootMargin: REVEAL_MARGIN },
    )
    observer.observe(element)
    return () => {
      observer.disconnect()
      // Unmounted before it arrived (or remounted by a strict-mode check): never leave it hidden
      if (element.dataset.reveal === 'armed') delete element.dataset.reveal
    }
  }, [])

  return ref
}
