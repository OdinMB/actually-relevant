import { useEffect, useRef, useState, type RefObject } from 'react'

/** How far below or above the screen an element counts as near: what it loads is ready before the reader gets there. */
const NEAR_MARGIN = '600px 0px'

/**
 * Whether the element behind the returned ref has come within NEAR_MARGIN of the screen. Once
 * true it stays true, and the observer is gone. Where the browser has no IntersectionObserver it
 * is true at once, so whatever waits on it still shows.
 */
export function useNearViewport<T extends Element>(): [RefObject<T>, boolean] {
  const ref = useRef<T>(null)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')

  useEffect(() => {
    const element = ref.current
    if (near || !element) return
    const observer = new IntersectionObserver(
      entries => {
        if (!entries.some(entry => entry.isIntersecting)) return
        observer.disconnect()
        setNear(true)
      },
      { rootMargin: NEAR_MARGIN },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [near])

  return [ref, near]
}
