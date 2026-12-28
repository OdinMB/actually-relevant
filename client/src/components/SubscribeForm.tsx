import { useState, useRef, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { publicApi, ApiError } from '../lib/api'
import { BRAND, NEWSLETTER_PROMISE } from '../config'
import { turnstileSiteKey } from '../lib/turnstile'
import { isPrerendering } from '../lib/renderComplete'
import { useFormToken, type FormTokenStatus } from '../hooks/useFormToken'
import { useTurnstileChallenge } from '../hooks/useTurnstileChallenge'
import { FIELD_FOCUS } from '../lib/control-classes'
import { useUpliftingEdition } from '../contexts/PositivityContext'
import NewsletterEditionChoice from './NewsletterEditionChoice'
import { countSignup, type SignupSource } from '../lib/signupEvents'
import type { NewsletterEdition } from '@shared/types'

interface SubscribeFormProps {
  /** Called after successful submission (e.g. to close a modal) */
  onSuccess?: () => void
  /** Auto-focus the email input on mount */
  autoFocus?: boolean
  /** ID prefix for form elements (avoids collisions when rendered multiple times) */
  idPrefix?: string
  /** Hide the heading and tagline (when the parent provides its own) */
  hideHeading?: boolean
  /**
   * Shows a "Read past issues" link to /newsletter under the form, and is called when it is
   * followed (e.g. to close a modal). Leave it out on /newsletter, which lists the issues itself.
   */
  onPastIssuesClick?: () => void
  /** The surface the form sits on or was opened from, counted once the signup is accepted (lib/signupEvents). */
  source?: SignupSource
  /**
   * The edition to preselect when the page is about one (an Actually Uplifting issue), over where
   * the dial is. Without it the form follows the dial.
   */
  edition?: NewsletterEdition
  /**
   * The short form near the top of a page: Subscribe beside the email field, the edition choice
   * under them by name alone, its place kept while the form loads so the page under it never moves.
   */
  compact?: boolean
  /**
   * Keep the edition choice's place whenever it isn't offered, so the form's height never depends
   * on the token's answer: a form inside a page's content. The compact form always keeps it.
   */
  reserveEditionRow?: boolean
  /** The level of the paused and "Check your email" headings: h3 under a box's own h2. */
  statusHeadingLevel?: 'h2' | 'h3'
  /**
   * Told what the first token's answer offers, each time that changes, so a box around the form can
   * leave itself out while signups are paused or word itself for the editions. A signup refused as
   * paused is not reported: the reader who pressed Subscribe sees the notice in place.
   */
  onOffer?: (offer: SignupOffer) => void
}

/** What the first token's answer says the form offers. */
export type SignupOffer = 'checking' | 'paused' | 'unavailable' | 'one-edition' | 'editions'

/**
 * Whether the API takes signups: it answers the token request with SIGNUPS_PAUSED when not.
 * `unavailable`: both token attempts failed, so the form cannot be sent.
 */
type Availability = 'checking' | 'open' | 'paused' | 'unavailable'

type SubmitStatus = 'idle' | 'verifying' | 'loading' | 'success' | 'error'

/** Why the form token could not be fetched, which decides the line shown under the form. */
type UnavailableReason = 'unreachable' | 'rate-limited'

const UNAVAILABLE_NOTES: Record<UnavailableReason, string> = {
  unreachable: "The signup form can't load right now. Please reload the page or try again later.",
  // The token route has only the public API's request limits, not the signup limits.
  'rate-limited': "Too many requests from this network right now, so the signup form can't load. Please try again in a few minutes.",
}

const GENERIC_ERROR = 'Something went wrong. Please try again.'
// Told by the status alone: the signup POST sits behind the public API's request limit, shared with
// the other public routes, as well as its own per-minute and daily limits, so the line names none of them.
const RATE_LIMIT_ERROR = 'Too many requests from this network right now. Please try again in a few minutes, or tomorrow if this keeps happening.'

function isSignupsPaused(err: unknown): boolean {
  return err instanceof ApiError && err.code === 'SIGNUPS_PAUSED'
}

function isRateLimited(err: unknown): boolean {
  return err instanceof ApiError && err.status === 429
}

function submitLabel(status: SubmitStatus, availability: Availability): string {
  if (status === 'verifying') return 'Verifying...'
  if (status === 'loading') return 'Subscribing...'
  return availability === 'checking' ? 'Loading...' : 'Subscribe'
}

/**
 * Where the form's parts sit. Full: one column, the button across it. Compact: a grid with the
 * button beside the email field (wide enough for "Subscribing...", so the field never changes width)
 * and the edition choice and any message across both columns under them; the edition choice still
 * comes before the button in the order a keyboard reaches them. `editionRow`: the height the edition
 * choice takes (measured in the browser: 92px full, 48px compact), kept when it isn't offered.
 */
const LAYOUTS = {
  full: { form: 'space-y-4', email: '', input: 'px-4', edition: '', editionRow: 'h-[5.75rem]', message: '', button: 'w-full' },
  compact: {
    form: 'grid grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-3',
    email: 'col-start-1 row-start-1',
    // A little less inset, so the placeholder shows whole beside the button on a phone
    input: 'px-3',
    edition: 'col-span-2 row-start-2',
    editionRow: 'h-12',
    message: 'col-span-2',
    button: 'col-start-2 row-start-1 w-32',
  },
} as const

/** A plausible address: something@domain.suffix, no spaces. The server validates fully. */
function isPlausibleEmail(address: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)
}

/**
 * A request for a signup form token, which also says whether the form offers the two editions
 * (`editionChoice`, the server has them open). Each answer is passed to `onEditionChoice`.
 */
function signupTokenFetcher(onEditionChoice: (offered: boolean) => void): () => Promise<string> {
  return async () => {
    const { token, editionChoice } = await publicApi.getSubscribeToken()
    onEditionChoice(editionChoice === true)
    return token
  }
}

/** Whether the form can be sent, from where its first form token stands. */
function availabilityOf(first: FormTokenStatus): Availability {
  if (first.status === 'loading') return 'checking'
  if (first.status === 'ready') return 'open'
  if (isSignupsPaused(first.error)) return 'paused'
  // Not while prerendering: the build's API may be unreachable, and the message would be
  // baked into every page's static HTML.
  return isPrerendering() ? 'checking' : 'unavailable'
}

export default function SubscribeForm({
  onSuccess,
  autoFocus = false,
  idPrefix = 'subscribe',
  hideHeading = false,
  onPastIssuesClick,
  source = 'other',
  edition: pageEdition,
  compact = false,
  reserveEditionRow = false,
  statusHeadingLevel: StatusHeading = 'h2',
  onOffer,
}: SubscribeFormProps) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<SubmitStatus>('idle')
  const [errorMessage, setErrorMessage] = useState('')
  const [website, setWebsite] = useState('') // honeypot — humans never fill this
  // Offered only when the token's answer says so; preselected to the edition the page names, else
  // to where the reader is (inside the Actually Uplifting edition, that edition).
  const [editionChoice, setEditionChoice] = useState(false)
  const inUpliftingEdition = useUpliftingEdition()
  const preselected: NewsletterEdition = pageEdition ?? (inUpliftingEdition ? 'uplifting' : 'full')
  const [edition, setEdition] = useState<NewsletterEdition>(preselected)
  // A change of what to preselect moves the choice with it: the dial moving into or out of the
  // edition while the form on /newsletter stays mounted, or the page naming another edition
  const [preselectedFor, setPreselectedFor] = useState(preselected)
  if (preselectedFor !== preselected) {
    setPreselectedFor(preselected)
    setEdition(preselected)
  }
  // The anti-bot form token, fetched on mount; its answer also says whether signups are open.
  // If both attempts fail, submit stays disabled (the API is unreachable anyway) and the
  // reader is told.
  const signupToken = useFormToken(signupTokenFetcher(setEditionChoice), { isFinal: isSignupsPaused })
  // The signup itself can be refused as paused too.
  const [pausedAtSubmit, setPausedAtSubmit] = useState(false)
  const firstAnswer = availabilityOf(signupToken)
  const availability = pausedAtSubmit ? 'paused' : firstAnswer
  const offer: SignupOffer = firstAnswer === 'open' ? (editionChoice ? 'editions' : 'one-edition') : firstAnswer
  useEffect(() => {
    onOffer?.(offer)
  }, [offer, onOffer])
  const unavailableReason: UnavailableReason = signupToken.status === 'failed' && isRateLimited(signupToken.error) ? 'rate-limited' : 'unreachable'
  // Turnstile loads only on submit, so visitors who never sign up never contact Cloudflare.
  const [turnstileFailed, setTurnstileFailed] = useState(false)
  const { containerRef: turnstileContainerRef, getToken: getTurnstileToken } = useTurnstileChallenge()
  const emailInputRef = useRef<HTMLInputElement>(null)
  const successHeadingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (autoFocus) {
      requestAnimationFrame(() => emailInputRef.current?.focus())
    }
  }, [autoFocus])

  // "Check your email" replaces the form and its focused Subscribe button; focus moves to its
  // heading so a screen reader announces it, and keyboard focus stays where the form was.
  useEffect(() => {
    if (status === 'success') successHeadingRef.current?.focus()
  }, [status])

  const siteKey = turnstileSiteKey()
  const busy = status === 'verifying' || status === 'loading'
  const canSubmit = !busy && availability === 'open'
  // Notes under the form: centered under its own heading (the modal), left-aligned in a parent's column (/newsletter).
  const noteAlign = hideHeading ? 'text-left' : 'text-center'
  const layout = LAYOUTS[compact ? 'compact' : 'full']

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const address = email.trim()
    if (!canSubmit) return
    if (!isPlausibleEmail(address)) {
      setTurnstileFailed(false)
      setStatus('error')
      setErrorMessage('Please enter a valid email address.')
      return
    }

    setErrorMessage('')
    setTurnstileFailed(false)
    // A token is single-use, so every submit runs a fresh challenge.
    let turnstileToken: string | undefined
    if (siteKey) {
      setStatus('verifying')
      try {
        turnstileToken = await getTurnstileToken(siteKey)
      } catch {
        setStatus('idle')
        setTurnstileFailed(true)
        return
      }
    }

    setStatus('loading')
    try {
      // A token the server would drop still gets a success reply, and no email would come.
      const formToken = await signupToken.getPostableToken()
      const result = await publicApi.subscribe({
        email: address,
        ...(website ? { website } : {}),
        formToken,
        ...(turnstileToken ? { turnstileToken } : {}),
        ...(editionChoice ? { edition } : {}),
      })
      if (!result.success) {
        setStatus('error')
        setErrorMessage(result.message || GENERIC_ERROR)
        return
      }
      setStatus('success')
      countSignup(source)
    } catch (err) {
      if (isSignupsPaused(err)) {
        setPausedAtSubmit(true)
        return
      }
      setStatus('error')
      setErrorMessage(isRateLimited(err) ? RATE_LIMIT_ERROR : GENERIC_ERROR)
    }
  }

  if (availability === 'paused') {
    return (
      <div className="text-center py-4" role="status">
        <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-amber-50 flex items-center justify-center">
          <svg className="w-6 h-6 text-amber-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        </div>
        <StatusHeading id={`${idPrefix}-title`} className="text-xl font-bold text-neutral-900 mb-2">
          Signups are paused
        </StatusHeading>
        <p className="text-neutral-600 text-sm mb-6">
          New newsletter registrations are temporarily disabled. We expect to have them back up again soon — thanks for your patience.
        </p>
        {onSuccess && (
          <button
            onClick={onSuccess}
            className="px-6 py-2.5 bg-brand-600 text-white text-sm font-semibold rounded-lg hover:bg-brand-700 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            Got it
          </button>
        )}
      </div>
    )
  }

  if (status === 'success') {
    return (
      <div className="text-center py-4" role="status">
        <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-green-50 flex items-center justify-center">
          <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
          </svg>
        </div>
        <StatusHeading ref={successHeadingRef} tabIndex={-1} className="text-xl font-bold text-neutral-900 mb-2 focus:outline-none">
          Check your email
        </StatusHeading>
        {/* The server answers alike when it sends nothing (an address already subscribed, or one sent a
            link recently), so these words must hold then too (.context/subscription.md, "Client Behavior"). */}
        <p className="text-neutral-600 text-sm mb-3">
          A confirmation link is on its way to <strong>{email}</strong>, unless you're already subscribed. Click the link to start receiving our weekly
          newsletter.
        </p>
        <p className="text-neutral-600 text-sm mb-6">
          It usually arrives within minutes, but at busy times it can take a few hours. If you can't find it, please check your spam folder. Signed up recently?
          We don't send a second link that soon, so use the earlier one.
        </p>
        {onSuccess && (
          <button
            onClick={onSuccess}
            className="px-6 py-2.5 bg-brand-600 text-white text-sm font-semibold rounded-lg hover:bg-brand-700 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2"
          >
            Done
          </button>
        )}
      </div>
    )
  }

  return (
    <>
      {!hideHeading && (
        <div className="text-center mb-6">
          <h2 id={`${idPrefix}-title`} className="text-xl font-bold text-neutral-900 mb-1">
            Stay informed
          </h2>
          <p className="text-neutral-500 text-sm">
            {BRAND.claim} Weekly to your inbox. {BRAND.claimSupport}
          </p>
        </div>
      )}

      <form onSubmit={handleSubmit} className={layout.form}>
        <div className={layout.email}>
          <label htmlFor={`${idPrefix}-email`} className="sr-only">
            Email address
          </label>
          <input
            ref={emailInputRef}
            id={`${idPrefix}-email`}
            type="email"
            value={email}
            onChange={e => setEmail(e.target.value.trim())}
            placeholder="you@example.com"
            required
            autoComplete="email"
            className={`w-full ${layout.input} py-3 text-base border border-neutral-500 rounded-lg bg-neutral-50 focus:bg-white ${FIELD_FOCUS} transition-colors`}
            aria-describedby={[availability === 'unavailable' && `${idPrefix}-unavailable`, errorMessage && `${idPrefix}-error`, `${idPrefix}-promise`]
              .filter(Boolean)
              .join(' ')}
          />
        </div>

        {editionChoice ? (
          <NewsletterEditionChoice idPrefix={idPrefix} value={edition} onChange={setEdition} compact={compact} className={layout.edition} />
        ) : (
          // Inside a page's content, the text under the form never moves for the token's answer
          (compact || reserveEditionRow) && <div data-edition-placeholder className={`${layout.edition} ${layout.editionRow}`} aria-hidden="true" />
        )}

        {/* Honeypot — hidden from humans */}
        <div aria-hidden="true" className="absolute -left-[9999px] -top-[9999px]">
          <label htmlFor={`${idPrefix}-website`}>Website</label>
          <input id={`${idPrefix}-website`} type="text" value={website} onChange={e => setWebsite(e.target.value)} tabIndex={-1} autoComplete="off" />
        </div>

        {/* Stays empty unless Cloudflare needs the visitor to interact during a submit. */}
        {siteKey && <div ref={turnstileContainerRef} className={`empty:hidden ${layout.message}`} />}

        {turnstileFailed && (
          <p className={`text-sm text-red-600 ${layout.message}`} role="alert">
            The human check couldn't load. Please press Subscribe to try again.
          </p>
        )}

        {status === 'error' && (
          <p id={`${idPrefix}-error`} className={`text-sm text-red-600 ${layout.message}`} role="alert">
            {errorMessage}
          </p>
        )}

        <button
          type="submit"
          disabled={!canSubmit}
          className={`${layout.button} py-3 bg-brand-600 text-white text-sm font-semibold rounded-lg hover:bg-brand-700 transition-colors focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 disabled:opacity-60 disabled:cursor-not-allowed`}
        >
          {submitLabel(status, availability)}
        </button>
      </form>

      {/* Always mounted, so screen readers announce the message when it appears. */}
      <div role="status">
        {availability === 'unavailable' && (
          <p id={`${idPrefix}-unavailable`} className={`mt-4 ${noteAlign} text-sm text-neutral-700`}>
            {UNAVAILABLE_NOTES[unavailableReason]}
          </p>
        )}
      </div>
      <p id={`${idPrefix}-promise`} className={`mt-3 ${noteAlign} text-sm text-neutral-600`}>
        {NEWSLETTER_PROMISE}
      </p>
      {onPastIssuesClick && (
        <p className={`${noteAlign} text-sm`}>
          <Link
            to="/newsletter"
            onClick={onPastIssuesClick}
            className="inline-block py-1 text-brand-700 underline underline-offset-2 hover:text-brand-800 rounded px-0.5 focus-visible:ring-2 focus-visible:ring-brand-500"
          >
            Read past issues
          </Link>
        </p>
      )}
    </>
  )
}
