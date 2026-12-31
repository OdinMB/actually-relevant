import { z } from 'zod'
import { config } from '../config.js'

const editionSchema = z.enum(['full', 'uplifting'])

export const createNewsletterSchema = z.object({
  title: z.string().min(1, 'Title is required'),
  edition: editionSchema.optional(),
})

export const updateNewsletterSchema = z.object({
  title: z.string().min(1).optional(),
  content: z.string().optional(),
  html: z.string().optional(),
  storyIds: z.array(z.string().uuid()).optional(),
  selectedStoryIds: z.array(z.string().uuid()).optional(),
  status: z.enum(['draft', 'published']).optional(),
})

/**
 * Generate Longlist's options (`POST /:id/assign`): which published stories the longlist takes. Any
 * date replaces the weekly window; none set gives the weekly longlist exactly as the job builds it.
 */
export const longlistOptionsSchema = z
  .object({
    crawledAfter: z.string().datetime().optional(),
    crawledBefore: z.string().datetime().optional(),
    /** No date limit at all: every published story, whenever found (with a search or filter, typically). */
    anyDate: z.boolean().optional(),
    issueId: z.string().min(1).optional(),
    search: z.string().trim().max(200).optional(),
    minRelevance: z.number().int().min(1).max(10).optional(),
    upliftingOnly: z.boolean().optional(),
  })
  .strict()
  .refine(o => !o.crawledAfter || !o.crawledBefore || o.crawledAfter <= o.crawledBefore, {
    message: 'The start date must not be after the end date',
    path: ['crawledBefore'],
  })
  .refine(o => !o.anyDate || (!o.crawledAfter && !o.crawledBefore), { message: 'Any date takes no dates', path: ['anyDate'] })
  .default({})

/**
 * Select Stories' options (`POST /:id/select`): how many stories, per topic or in total, and an
 * editor's brief for the model. None set gives the weekly selection exactly as the job makes it.
 */
export const selectOptionsSchema = z
  .object({
    perTopic: z.number().int().min(1).max(config.newsletter.choice.maxPerTopic).optional(),
    total: z.number().int().min(1).max(config.newsletter.choice.maxTotal).optional(),
    brief: z.string().trim().max(config.newsletter.choice.maxBriefChars).optional(),
  })
  .strict()
  .refine(o => o.perTopic === undefined || o.total === undefined, { message: 'Ask for stories per topic or in total, not both', path: ['total'] })
  .transform(o => ({ ...o, brief: o.brief || undefined }))
  .default({})

export const sendLiveSchema = z.object({
  scheduledFor: z.string().datetime().optional(),
})

export const newsletterQuerySchema = z.object({
  status: z.enum(['draft', 'published']).optional(),
  edition: editionSchema.optional(),
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(100).optional(),
})

/** `GET /api/newsletters`: the public archive of published issues, of both editions or one. */
export const publicNewsletterQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  pageSize: z.coerce.number().int().positive().max(50).optional(),
  edition: editionSchema.optional(),
})
