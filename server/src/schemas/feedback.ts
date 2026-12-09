import type { FeedbackCategory } from '@prisma/client'

/** Every `FeedbackCategory` the schema knows; `correction` is a "Report an error" from a story page. */
export const FEEDBACK_CATEGORIES = ['general', 'bug', 'suggestion', 'other', 'correction'] as const satisfies readonly FeedbackCategory[]

/** How the owner's notice and its push name a submission's category. */
export const FEEDBACK_CATEGORY_LABELS: Record<FeedbackCategory, string> = {
  general: 'General',
  bug: 'Bug',
  suggestion: 'Suggestion',
  other: 'Other',
  correction: 'Report an error',
}
