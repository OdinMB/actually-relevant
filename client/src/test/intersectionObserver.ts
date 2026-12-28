import { act } from '@testing-library/react'
import { vi } from 'vitest'

/**
 * A stand-in IntersectionObserver whose callback the test calls, as the browser would on scrolling.
 * Undo it with `vi.unstubAllGlobals()`.
 */
export function stubIntersectionObserver() {
  const observers: { callback: IntersectionObserverCallback; options?: IntersectionObserverInit; disconnected: boolean }[] = []
  class FakeObserver {
    private entry: (typeof observers)[number]
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      this.entry = { callback, options, disconnected: false }
      observers.push(this.entry)
    }
    observe() {}
    unobserve() {}
    disconnect() {
      this.entry.disconnected = true
    }
    takeRecords() {
      return []
    }
  }
  vi.stubGlobal('IntersectionObserver', FakeObserver)
  const scrollNear = (isIntersecting: boolean) =>
    act(() => {
      for (const observer of observers) {
        observer.callback([{ isIntersecting } as IntersectionObserverEntry], observer as unknown as IntersectionObserver)
      }
    })
  return { observers, scrollNear }
}
