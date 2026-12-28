import { useSubscribe } from './SubscribeProvider'
import { BRAND, NEWSLETTER_PROMISE } from '../config'
import { useUpliftingEdition } from '../contexts/PositivityContext'
import { FOCUS_RING } from '../lib/control-classes'
import type { SignupSource } from '../lib/signupEvents'

function MailIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <path d="m3 7 9 6 9-6" />
    </svg>
  )
}

/** The dark "Get the newsletter" button with the mail icon, opening the signup dialog: the home page's under the hero and the banner's. */
export function NewsletterButton({ source = 'home_button', describedBy }: { source?: SignupSource; describedBy?: string }) {
  const { openSubscribe } = useSubscribe()

  return (
    <button
      type="button"
      onClick={() => openSubscribe({ source })}
      aria-describedby={describedBy}
      className={`inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-neutral-800 rounded-lg hover:bg-neutral-700 transition-colors ${FOCUS_RING} focus-visible:ring-offset-2`}
    >
      <MailIcon className="w-4 h-4" />
      Get the newsletter
    </button>
  )
}

export default function NewsletterBanner() {
  const inEdition = useUpliftingEdition()

  return (
    <div className="py-8 md:py-10 text-center max-w-2xl mx-auto">
      <div className="flex items-center justify-center gap-4 mb-5">
        <span className="flex-1 border-t border-neutral-200" aria-hidden="true" />
        <MailIcon className="w-5 h-5 text-brand-300" />
        <span className="flex-1 border-t border-neutral-200" aria-hidden="true" />
      </div>
      <p className="text-lg text-neutral-600 leading-relaxed mb-4">
        {inEdition ? `${BRAND.upliftingEdition}, once a week.` : <>Don&rsquo;t miss what&rsquo;s actually relevant.</>}
      </p>
      <NewsletterButton source="home_banner" />
      <p className="mt-3 text-sm text-neutral-600">{NEWSLETTER_PROMISE}</p>
    </div>
  )
}
