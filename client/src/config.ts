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
export const NEWSLETTER_PROMISE = 'Free, no ads, once a week. Unsubscribe anytime.'

// Canonical public URLs, from the site profile. Use these instead of writing the addresses inline.
// null: the profile leaves the link out, and so does every place that shows it.
export const SITE_URL = SITE_PROFILE.siteUrl
export const KOFI_URL: string | null = SITE_PROFILE.support?.url ?? null
export const BLUESKY_PROFILE_URL: string | null = SITE_PROFILE.social.bluesky
export const MASTODON_PROFILE_URL: string | null = SITE_PROFILE.social.mastodon
export const GITHUB_REPO_URL = SITE_PROFILE.social.githubRepo
export const GITHUB_LICENSE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`
export const APPLE_PODCASTS_URL: string | null = SITE_PROFILE.social.applePodcasts
