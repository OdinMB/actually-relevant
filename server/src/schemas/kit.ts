import { z } from 'zod'
import { ISSUE_SLUG_PATTERN, makeADifferenceItem } from './issue.js'
import { createFeedChangeSchema, feedChangesetSchema, MAX_FEED_CHANGES } from './feedChangeset.js'

/**
 * A starter kit (`kits/README.md`): a new site's topics, rating guidelines and sources in one folder.
 * `kit.json` holds the issues, parents with their sub-issues nested; `feeds.json` is a feed
 * changeset (`feedChangeset.ts`) of `create` changes only, so the admin's "Import changes" takes it
 * as it is. Every object is strict: a misspelled key is an error, not a silently empty field.
 */

export const KIT_FORMAT = 'actually-relevant/kit'
export const KIT_VERSION = 1

/** Prose for a prompt or a page: one string, or its lines, joined with newlines when read. */
const textSchema = z.union([z.string(), z.array(z.string())]).transform(text => (Array.isArray(text) ? text.join('\n') : text))

const issueFields = {
  /** A fixed id, so the rows keep their ids across databases; optional, the database makes one without. */
  id: z.string().uuid().optional(),
  slug: z.string().regex(ISSUE_SLUG_PATTERN, 'Slug must be lowercase words joined by hyphens'),
  name: z.string().min(1),
  description: textSchema,
  promptFactors: textSchema,
  promptAntifactors: textSchema.optional(),
  promptRatings: textSchema,
  /** The pre-assessment rating a story of this issue needs to be fully assessed; unset, the global one. */
  minPreRating: z.number().int().min(1).max(10).optional(),
  intro: textSchema.optional(),
  evaluationIntro: textSchema.optional(),
  evaluationCriteria: z.array(z.string().min(1)).optional(),
  makeADifference: z.array(makeADifferenceItem.strict()).optional(),
}

export const kitChildIssueSchema = z.object(issueFields).strict()

export const kitParentIssueSchema = z.object({ ...issueFields, children: z.array(kitChildIssueSchema).optional() }).strict()

/** `kit.json`. */
export const kitManifestSchema = z
  .object({
    format: z.literal(KIT_FORMAT),
    version: z.literal(KIT_VERSION),
    name: z.string().min(1),
    description: z.string().min(1),
    issues: z.array(kitParentIssueSchema).min(1, 'A kit needs at least one issue'),
  })
  .strict()

/** `feeds.json`: a feed changeset whose changes all create a feed. */
export const kitFeedsSchema = feedChangesetSchema.extend({
  changes: z.array(createFeedChangeSchema).min(1, 'feeds.json has no feeds').max(MAX_FEED_CHANGES, `At most ${MAX_FEED_CHANGES} feeds per kit`),
})

export type KitManifest = z.infer<typeof kitManifestSchema>
export type KitFeedsFile = z.infer<typeof kitFeedsSchema>
