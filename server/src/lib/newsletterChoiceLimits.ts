import { readFileSync } from 'fs'
import { z } from 'zod'

/**
 * What an editor may ask of a newsletter issue's longlist and selection, from
 * shared/newsletterChoiceLimits.json: the one list the admin's forms read too, so the server's checks
 * and the forms cannot drift (`.context/newsletter-podcast.md`, "Story selection"). Read at startup
 * as `charterLimits.ts` reads its file; a missing or malformed file stops the server at boot.
 */
export const NEWSLETTER_CHOICE_LIMITS_FILE = new URL('../../../shared/newsletterChoiceLimits.json', import.meta.url)

const whole = z.number().int().positive()
const limitsSchema = z.object({ maxLonglist: whole, maxPerTopic: whole, maxTotal: whole, maxBriefChars: whole })

export type NewsletterChoiceLimits = z.infer<typeof limitsSchema>

export function loadNewsletterChoiceLimits(file: URL | string = NEWSLETTER_CHOICE_LIMITS_FILE): NewsletterChoiceLimits {
  return limitsSchema.parse(JSON.parse(readFileSync(file, 'utf8')))
}
