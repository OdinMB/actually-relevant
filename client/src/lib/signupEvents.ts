import { siteStats } from './analytics'

/**
 * Which surface a newsletter signup came from, counted as the Pirsch event "Newsletter sign-up" with
 * that surface as its `place` (`.context/subscription.md`, "Signup sources"). No address, no id and
 * no other data leaves with it.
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

/** The event's name. Keep it: a renamed event starts a new line in the statistics. */
export const SIGNUP_EVENT = 'Newsletter sign-up'

/** Count one completed signup from `source`. */
export function countSignup(source: SignupSource = 'other'): void {
  siteStats.event(SIGNUP_EVENT, { place: source })
}
