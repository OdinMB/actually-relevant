import { AI_DISCLOSURE_COPY } from './ai/aiDisclosureCopy'
import { ROW_ICON_TARGET } from '../lib/control-classes'
import { useCopyWithStatus } from '../hooks/useCopyWithStatus'
import { BLUESKY_TEXT_LIMIT, REDDIT_TITLE_LIMIT, fitShareText } from '../lib/sharePrefill'

interface ShareButtonsProps {
  url: string
  title: string
  description: string
}

const btnClass = `${ROW_ICON_TARGET} rounded text-neutral-500 hover:text-brand-700 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500`

const COPY_LINK = { copied: 'Copied!', failed: 'Could not copy. Please copy the address from your browser.', copiedVisibleMs: 2000 }

const COPY_STATUS_CLASS = { idle: '', copied: 'text-green-700', failed: 'text-neutral-600' } as const

export default function ShareButtons({ url, title, description }: ShareButtonsProps) {
  // The status region below is always in the page, so the result is announced (useCopyWithStatus)
  const { status: copyStatus, message: copyMessage, copy } = useCopyWithStatus(COPY_LINK)
  // The prefill becomes the visitor's own post text, so it says that the blurb is AI-written
  const shareText = `${description} ${AI_DISCLOSURE_COPY.shareSuffix}`

  // Try native Web Share API on supported devices
  async function handleNativeShare() {
    try {
      await navigator.share({ title, text: shareText, url })
    } catch {
      // User cancelled or API not available — ignore
    }
  }

  const encodedUrl = encodeURIComponent(url)
  const encodedTitle = encodeURIComponent(title)
  const encodedDesc = encodeURIComponent(shareText)
  // WhatsApp's and Bluesky's share links take one text, so the address goes at its end
  const encodedTextWithUrl = encodeURIComponent(`${shareText} ${url}`)
  // Bluesky and Reddit cap the length: the blurb is shortened there, never the AI note or the address
  const blueskyText = `${fitShareText(description, AI_DISCLOSURE_COPY.shareSuffix, BLUESKY_TEXT_LIMIT, ` ${url}`.length)} ${url}`
  const redditTitle = fitShareText(description, AI_DISCLOSURE_COPY.shareSuffix, REDDIT_TITLE_LIMIT)

  const supportsShare = typeof navigator !== 'undefined' && !!navigator.share

  return (
    <>
      {supportsShare && (
        <button onClick={handleNativeShare} className={btnClass} aria-label="Share">
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 12v8a2 2 0 002 2h12a2 2 0 002-2v-8M16 6l-4-4-4 4M12 2v13" />
          </svg>
        </button>
      )}

      {/* X / Twitter */}
      <a
        href={`https://x.com/intent/tweet?url=${encodedUrl}&text=${encodedDesc}`}
        target="_blank"
        rel="noopener noreferrer"
        className={btnClass}
        aria-label="Share on X"
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      </a>

      {/* Bluesky */}
      <a
        href={`https://bsky.app/intent/compose?text=${encodeURIComponent(blueskyText)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={btnClass}
        aria-label="Share on Bluesky"
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M5.202 2.857C7.954 4.922 10.913 9.11 12 11.358c1.087-2.247 4.046-6.436 6.798-8.501C20.783 1.366 24 .213 24 3.883c0 .733-.42 6.156-.667 7.037-.856 3.061-3.978 3.842-6.755 3.37 4.854.826 6.089 3.562 3.422 6.299-5.065 5.196-7.28-1.304-7.847-2.97-.104-.305-.152-.448-.153-.327-.001-.121-.05.022-.153.327-.568 1.666-2.782 8.166-7.847 2.97-2.667-2.737-1.432-5.473 3.422-6.3-2.777.473-5.899-.308-6.755-3.369C.42 10.04 0 4.616 0 3.883 0 .213 3.217 1.366 5.202 2.857Z" />
        </svg>
      </a>

      {/* LinkedIn */}
      <a
        href={`https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className={btnClass}
        aria-label="Share on LinkedIn"
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 01-2.063-2.065 2.064 2.064 0 112.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
        </svg>
      </a>

      {/* Reddit: a link post, its title the same prefilled text */}
      <a
        href={`https://www.reddit.com/submit?url=${encodedUrl}&title=${encodeURIComponent(redditTitle)}`}
        target="_blank"
        rel="noopener noreferrer"
        className={btnClass}
        aria-label="Share on Reddit"
      >
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm6.67 13.17c.03.2.04.4.04.6 0 3.07-3.57 5.56-7.97 5.56s-7.97-2.49-7.97-5.56c0-.2.02-.4.05-.6a1.75 1.75 0 1 1 1.93-2.85 8.6 8.6 0 0 1 4.7-1.49l.89-4.17a.37.37 0 0 1 .44-.29l2.95.63a1.24 1.24 0 1 1-.13.62l-2.64-.56-.8 3.77a8.57 8.57 0 0 1 4.64 1.49 1.75 1.75 0 1 1 1.87 2.85zM8.25 13.5a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0zm6.99 2.98a.31.31 0 0 0-.43 0 3.95 3.95 0 0 1-2.81.88 3.95 3.95 0 0 1-2.81-.88.31.31 0 0 0-.43.43 4.55 4.55 0 0 0 3.24 1.07 4.55 4.55 0 0 0 3.24-1.07.31.31 0 0 0 0-.43zm-.24-1.73a1.25 1.25 0 1 0 0-2.5 1.25 1.25 0 0 0 0 2.5z" />
        </svg>
      </a>

      {/* WhatsApp */}
      <a href={`https://wa.me/?text=${encodedTextWithUrl}`} target="_blank" rel="noopener noreferrer" className={btnClass} aria-label="Share on WhatsApp">
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M17.47 14.38c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.39-1.47-.88-.79-1.48-1.76-1.65-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.03-.52-.07-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.7.63.71.23 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35zM12.05 21.79h-.01a9.87 9.87 0 0 1-5.03-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.86 9.86 0 0 1-1.51-5.26c0-5.45 4.44-9.88 9.89-9.88a9.82 9.82 0 0 1 6.99 2.9 9.82 9.82 0 0 1 2.89 6.99c0 5.45-4.44 9.88-9.88 9.88zm8.41-18.3A11.82 11.82 0 0 0 12.05 0C5.5 0 .16 5.34.16 11.89c0 2.1.55 4.14 1.59 5.95L.06 24l6.3-1.65a11.88 11.88 0 0 0 5.68 1.45h.01c6.55 0 11.89-5.34 11.89-11.89 0-3.18-1.24-6.16-3.48-8.41z" />
        </svg>
      </a>

      {/* Email */}
      <a href={`mailto:?subject=${encodedTitle}&body=${encodedDesc}%0A%0A${encodedUrl}`} className={btnClass} aria-label="Share via email">
        <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
          />
        </svg>
      </a>

      {/* Copy link */}
      <button onClick={() => void copy(url)} className={btnClass} aria-label="Copy link">
        {copyStatus === 'copied' ? (
          <svg className="w-3.5 h-3.5 text-green-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
          </svg>
        ) : (
          <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101M10.172 13.828a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1"
            />
          </svg>
        )}
      </button>
      <span className={`text-xs ${COPY_STATUS_CLASS[copyStatus]}`} role="status">
        {copyMessage}
      </span>
    </>
  )
}
