/**
 * Which surface a newsletter signup came from, counted as a Simple Analytics event
 * (`.context/subscription.md`, "Signup sources"): only an event name, such as
 * `newsletter_signup_story_end`, through the `sa_event` function of the Simple Analytics script the
 * site already loads (index.html). No address, no id and no other data leaves with it. Nothing is
 * counted while the script is not loaded (blocked, Do Not Track, not yet arrived) or in tests.
 */

/** Where a signup form was opened or shown. `other`: a form whose surface was not named. */
export const SIGNUP_SOURCES = [
  'home_button',
  'home_banner',
  'story_end',
  'story_inline',
  'newsletter_page',
  'newsletter_issue',
  'issue_top',
  'ongoing_inline',
  'glossary_inline',
  'edition_page',
  'subscribed_page',
  'podcast',
  'landing',
  'year_review',
  'other',
] as const

export type SignupSource = (typeof SIGNUP_SOURCES)[number]

/** The event a completed signup from `source` counts as: lowercase letters and underscores, as Simple Analytics wants. */
export function signupEventName(source: SignupSource): string {
  return `newsletter_signup_${source}`
}

type SaEvent = (eventName: string) => void

/** Count one completed signup from `source`; never throws. */
export function countSignup(source: SignupSource = 'other'): void {
  try {
    const saEvent = (window as Window & { sa_event?: SaEvent }).sa_event
    if (typeof saEvent === 'function') saEvent(signupEventName(source))
  } catch {
    // Counting never stands in the reader's way
  }
}
