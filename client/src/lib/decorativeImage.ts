/**
 * Decorative images a fork may not have: a homepage topic illustration (`/illustrations/<slug>.png`) is a
 * hand-made file per topic, and a topic without one should show nothing rather than a broken-image frame.
 */

/** Hides an image whose file failed to load. A ref callback, so it also catches a failure before hydration. */
export function hideIfBroken(img: HTMLImageElement | null): void {
  if (img && img.complete && img.naturalWidth === 0) img.hidden = true
}

/** The `onError` handler for a failure after mount. */
export function hideOnError(event: { currentTarget: HTMLImageElement }): void {
  event.currentTarget.hidden = true
}
