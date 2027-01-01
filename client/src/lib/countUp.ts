/*
 * The year in review's count-ups (`.context/public-website.md`, "Year in review", "Motion"): a figure
 * that counts from 0 to its value as it scrolls into view. Only the visible digits change; the figure's
 * text for screen readers is the value throughout.
 */

/** How long a count takes, in milliseconds. */
export const COUNT_UP_MS = 1400

/** The figure shown at `progress` (0 to 1) of the count: eased out, so it slows into the value, and whole. */
export function countAt(value: number, progress: number): number {
  const t = Math.min(1, Math.max(0, progress))
  return Math.round(value * (1 - Math.pow(1 - t, 3)))
}

/**
 * Counts `element`'s text from 0 to `value`, frame by frame, in `format`. It rewrites the text node React
 * rendered rather than replacing it, so React's own node stays the one on the page.
 */
export function runCountUp(element: Element, value: number, format: (n: number) => string, duration = COUNT_UP_MS): void {
  const write = (text: string) => {
    const node = element.firstChild
    if (node && node.nodeType === Node.TEXT_NODE) node.nodeValue = text
    else element.textContent = text
  }
  write(format(0))
  let start: number | null = null
  const step = (now: number) => {
    start ??= now
    const progress = (now - start) / duration
    write(format(countAt(value, progress)))
    if (progress < 1) requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}
