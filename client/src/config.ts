import { SITE_PROFILE } from './siteProfile'

// Centralized brand copy used across the site, from the site profile (shared/site-profile.json)
export const BRAND = {
  claim: SITE_PROFILE.claim,
  claimSupport: SITE_PROFILE.claimSupport,
  // The second edition: the site with the Mood Dial at "Only uplifting" (contexts/PositivityContext.tsx)
  upliftingEdition: SITE_PROFILE.upliftingEditionName,
} as const

/** The site's name, wherever a page names the site. */
export const SITE_NAME = SITE_PROFILE.name

// What a subscriber gets, shown at every newsletter signup. Keep it true: one issue a week (the
// generate_newsletter and publish_newsletter jobs, .context/newsletter-podcast.md), and Plunk puts an
// unsubscribe link in every email. No weekday: Saturday 04:30 UTC is still Friday in the Americas.
export const NEWSLETTER_TERMS = 'Free, no ads'
export const NEWSLETTER_PROMISE = `${NEWSLETTER_TERMS}, once a week. Unsubscribe anytime.`

// What the newsletter is, said where the site asks for the signup: the heading of the signup inside
// a story, and with NEWSLETTER_TERMS the line under the home page's button. No count and no weekday,
// for the reasons above.
export const NEWSLETTER_PITCH = 'One email a week with the stories that mattered most'

// The same ask on a page that follows one topic across stories (an ongoing story, a glossary entry).
export const FOLLOW_PITCH = 'Follow stories like this: one email a week'

// Canonical public URLs, from the site profile. Use these instead of writing the addresses inline.
// null: the profile leaves the link out, and so does every place that shows it.
export const SITE_URL = SITE_PROFILE.siteUrl
export const KOFI_URL: string | null = SITE_PROFILE.support?.url ?? null
// This site's profile names the Bluesky account by its DID, which never changes, so the link survives a
// handle change (.context/bluesky.md, "Domain handle")
export const BLUESKY_PROFILE_URL: string | null = SITE_PROFILE.social.bluesky
export const MASTODON_PROFILE_URL: string | null = SITE_PROFILE.social.mastodon
export const GITHUB_REPO_URL = SITE_PROFILE.social.githubRepo
export const GITHUB_LICENSE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`
export const APPLE_PODCASTS_URL: string | null = SITE_PROFILE.social.applePodcasts
