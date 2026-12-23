import { useCallback, useEffect, useRef, useState } from 'react'

/** How long the status stays empty before a result shows: long enough for screen readers to register the change. */
export const REANNOUNCE_DELAY_MS = 100

export type CopyStatus = 'idle' | 'copied' | 'failed'

export interface CopyStatusOptions {
  /** What the status says once the text is copied, in the caller's words ("Copied", "Copied!"). */
  copied: string
  /** What it says when the browser does not copy: where to find the text instead. */
  failed: string
  /** How long the "copied" words stay; the failure words stay, since they tell the reader what to do. */
  copiedVisibleMs: number
}

/**
 * Copies a text to the clipboard and says how it went, for a status region (`role="status"`) the
 * caller keeps in the page at all times, so screen readers announce the result when its text changes.
 * Each copy empties the region first and shows the result a moment later, so a second "Copied" in a
 * row is a change and is announced too. A browser without the Clipboard API (an insecure context, an
 * old browser) counts as a failure. Used by every copy control on the public site: the story page's
 * Copy link, the podcast page's Copy RSS feed and the newsletter issue's Copy link.
 */
export function useCopyWithStatus({ copied, failed, copiedVisibleMs }: CopyStatusOptions) {
  const [status, setStatus] = useState<CopyStatus>('idle')
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timer.current), [])

  const show = useCallback(
    (result: 'copied' | 'failed') => {
      clearTimeout(timer.current)
      setStatus('idle')
      timer.current = setTimeout(() => {
        setStatus(result)
        if (result === 'copied') timer.current = setTimeout(() => setStatus('idle'), copiedVisibleMs)
      }, REANNOUNCE_DELAY_MS)
    },
    [copiedVisibleMs],
  )

  const copy = useCallback(
    async (text: string) => {
      clearTimeout(timer.current)
      try {
        // Throws where the browser has no Clipboard API (an insecure context, an old browser)
        await navigator.clipboard.writeText(text)
        show('copied')
      } catch {
        show('failed')
      }
    },
    [show],
  )

  const message = status === 'copied' ? copied : status === 'failed' ? failed : ''
  return { status, message, copy }
}
