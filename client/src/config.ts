// Centralized brand copy used across the site
export const BRAND = {
  claim: 'News that matters to humanity.',
  claimSupport: 'Curated with care by AI.',
  // The second edition: the site with the Mood Dial at "Only uplifting" (contexts/PositivityContext.tsx)
  upliftingEdition: 'Actually Uplifting',
} as const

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

// Canonical public URLs. Use these instead of writing the addresses inline.
export const SITE_URL = 'https://actuallyrelevant.news'
export const KOFI_URL = 'https://ko-fi.com/odinmb'
// By the account's DID, which never changes, so the link survives a handle change (.context/bluesky.md, "Domain handle")
export const BLUESKY_PROFILE_URL = 'https://bsky.app/profile/did:plc:sqk6cmqyunm5pvv3b5ozrmmh'
export const MASTODON_PROFILE_URL = 'https://mastodon.social/@actuallyrelevant'
export const GITHUB_REPO_URL = 'https://github.com/OdinMB/actually-relevant'
export const GITHUB_LICENSE_URL = `${GITHUB_REPO_URL}/blob/main/LICENSE`
export const APPLE_PODCASTS_URL = 'https://podcasts.apple.com/us/podcast/actually-relevant/id1751127139'
