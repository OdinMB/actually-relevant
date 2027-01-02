import { readFileSync } from 'fs'
import { z } from 'zod'

/**
 * Who this site is, from shared/site-profile.json: its name, addresses, operator, crawler identity,
 * donation page, social profiles, podcast identity and topic areas, the one file a fork edits
 * (`.context/site-profile.md`). The client reads the same file at build time
 * (client/src/siteProfile.ts). The server's tsconfig cannot import files outside `src/`, so it reads
 * the file at startup, as `staticRoutes.ts` does; the path is the same from `src/lib/` and
 * `dist/lib/`, and a missing or malformed file stops the server at boot.
 */
export const SITE_PROFILE_FILE = new URL('../../../shared/site-profile.json', import.meta.url)

/** The topic colors the client has a palette and a pattern for (client/src/lib/category-colors.ts). */
export const TOPIC_COLOR_NAMES = ['amber', 'teal', 'red', 'indigo'] as const
export type TopicColorName = (typeof TOPIC_COLOR_NAMES)[number]

/** An object that refuses unknown keys, so a misspelled field fails the boot, and allows a `$comment`. */
const commented = <T extends z.ZodRawShape>(shape: T) => z.object({ $comment: z.string().optional(), ...shape }).strict()

const text = z.string().min(1)
/** An absolute address with nothing after its path: the code appends paths to it. */
const baseUrl = z
  .string()
  .url()
  .refine(url => !url.endsWith('/'), 'must not end in a slash: paths are appended to it')
const link = z.string().url()
const listenLink = z.object({ name: text, url: link }).strict()
const knownLanguages = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' })
/**
 * A BCP 47 tag as `Intl` writes it ("es", "pt-BR"): the prompts, `<html lang>` and the feeds take it
 * as given. Its primary subtag is a 2- or 3-letter language `Intl` can name, so a well-formed word
 * ("spanish", "root") or the undetermined "und" is refused.
 */
const languageTag = z.string().refine(tag => {
  try {
    if (Intl.getCanonicalLocales(tag)[0] !== tag) return false
  } catch {
    return false
  }
  const primary = tag.split('-')[0] ?? ''
  return /^[a-z]{2,3}$/.test(primary) && primary !== 'und' && knownLanguages.of(primary) !== undefined
}, 'language must be a BCP 47 language tag in its canonical form, such as "es", "es-CL" or "pt-BR"')
const person = z.object({ name: text, postalAddress: z.array(text).min(1) }).strict()

const siteProfileSchema = commented({
  name: text,
  titleTagline: text,
  claim: text,
  claimSupport: text,
  upliftingEditionName: text,
  /** The language readers get (`.context/site-profile.md`, "Language"); English when left out. */
  language: languageTag.default('en'),
  siteUrl: baseUrl,
  apiUrl: baseUrl,
  operator: commented({
    name: text,
    postalAddress: z.array(text).min(1),
    email: z.string().email(),
    editoriallyResponsible: person,
    founderProfile: z.boolean(),
  }),
  crawler: commented({ productToken: z.string().regex(/^[A-Za-z0-9_-]+$/, 'a robots.txt product token: letters, digits, _ and -'), infoUrl: baseUrl }),
  support: commented({ url: link, cta: text, pitch: text }).nullable(),
  social: commented({ githubRepo: link, bluesky: link.nullable(), mastodon: link.nullable(), applePodcasts: link.nullable() }),
  // Visitor statistics, which only the client sends by this code (client/src/lib/analytics.ts); none when null or left out
  analytics: commented({
    pirschCode: z
      .string()
      .regex(/^[A-Za-z0-9]+$/, "a Pirsch site's identification code")
      .nullable(),
  }).default({ pirschCode: null }),
  podcast: commented({
    showTitle: text,
    showAuthor: text,
    ownerEmail: z.string().email(),
    audioBaseUrl: baseUrl,
    artworkUrl: link,
    feedGuid: z.string().uuid(),
    categories: z.array(z.object({ name: text, subcategory: text.optional() }).strict()).min(1),
    listenLinks: z.array(listenLink),
    uplifting: commented({
      showTitle: text,
      // Empty keeps the show closed (services/podcastEdition.ts)
      artworkUrl: link.or(z.literal('')),
      feedGuid: z.string().uuid(),
      listenLinks: z.array(listenLink),
    }),
  }),
  topics: z
    .array(
      commented({
        slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'an issue slug'),
        name: text,
        color: z.enum(TOPIC_COLOR_NAMES),
        // The hashtags, without the `#`, a story's Bluesky post on this topic carries (services/socialHashtags.ts); none when left out
        hashtags: z.array(z.string().regex(/^[A-Za-z][A-Za-z0-9]*$/, 'a hashtag without its #: a letter, then letters and digits')).optional(),
      }),
    )
    .min(1)
    .refine(topics => new Set(topics.map(t => t.slug)).size === topics.length, 'a topic slug is listed twice'),
})

export type SiteProfile = z.infer<typeof siteProfileSchema>

/** Check a parsed profile; throws naming the first field that is wrong. */
export function parseSiteProfile(json: unknown): SiteProfile {
  return siteProfileSchema.parse(json)
}

export function loadSiteProfile(file: URL | string = SITE_PROFILE_FILE): SiteProfile {
  return parseSiteProfile(JSON.parse(readFileSync(file, 'utf8')))
}

/** The site's address as copy writes it, without the scheme: "actuallyrelevant.news". */
export function siteDomain(profile: SiteProfile): string {
  return new URL(profile.siteUrl).hostname
}

/** This site's profile, read once at startup. */
export const siteProfile: SiteProfile = loadSiteProfile()
