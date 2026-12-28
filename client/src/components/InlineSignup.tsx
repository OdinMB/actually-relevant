import { useState } from 'react'
import SubscribeForm, { type SignupOffer } from './SubscribeForm'
import { useNearViewport } from '../hooks/useNearViewport'
import { NewsletterIcon } from '../layouts/public/icons'
import type { SignupSource } from '../lib/signupEvents'

interface InlineSignupProps {
  /** What the reader gets, worded for the page; the block's heading and its name. */
  heading: string
  /** Prefix of the heading's and the form's ids, unique on the page. */
  idPrefix: string
  /** The surface, counted once a signup from it is accepted (lib/signupEvents). */
  source: SignupSource
  className?: string
}

/**
 * The newsletter signup inside a page's own content (a story after Why This Matters, an ongoing
 * story or a glossary entry at the end of its content): a heading worded for the page over the
 * site's signup form, with its edition choice while the editions are open and its promise line.
 * The form, and with it its token request, mounts only once the block comes near the screen, so a
 * reader who leaves before costs no request, as the dialog's form mounts only while open. The form
 * keeps one height whatever the token answers, and the block leaves itself out while signups are
 * paused. Nothing in it is AI-written: never put it inside a `data-ai-generated` element.
 */
export default function InlineSignup({ heading, idPrefix, source, className = '' }: InlineSignupProps) {
  const [ref, near] = useNearViewport<HTMLElement>()
  const [offer, setOffer] = useState<SignupOffer>('checking')
  const headingId = `${idPrefix}-heading`
  if (offer === 'paused') return null
  return (
    <section ref={ref} aria-labelledby={headingId} className={`rounded-lg border border-neutral-200 bg-neutral-50 px-5 py-6 sm:px-8 ${className}`}>
      <h2 id={headingId} className="mb-4 flex items-start gap-2 text-lg font-bold leading-snug text-neutral-900">
        <NewsletterIcon className="mt-1 h-5 w-5 shrink-0 text-brand-700" />
        {heading}
      </h2>
      <div className="max-w-md">
        {near ? (
          <SubscribeForm hideHeading idPrefix={idPrefix} source={source} reserveEditionRow statusHeadingLevel="h3" onOffer={setOffer} />
        ) : (
          // Until then, the form's height (measured in the browser: 250px, its edition row kept)
          <div className="h-[15.625rem]" aria-hidden="true" />
        )}
      </div>
    </section>
  )
}
