import type { StoryStatus, EmotionTag, JobName } from '@shared/types'
import { BRAND } from '../config'

export type BadgeVariant = 'gray' | 'blue' | 'yellow' | 'green' | 'red' | 'purple' | 'pink' | 'orange'

export const STATUS_VARIANTS: Record<StoryStatus, BadgeVariant> = {
  fetched: 'gray',
  pre_analyzed: 'blue',
  analyzed: 'yellow',
  selected: 'purple',
  published: 'green',
  rejected: 'red',
  trashed: 'orange',
}

export const EMOTION_VARIANTS: Record<EmotionTag, BadgeVariant> = {
  uplifting: 'green',
  frustrating: 'orange',
  scary: 'red',
  calm: 'blue',
}

export const JOB_DISPLAY_NAMES: Record<JobName, string> = {
  intake_chain: 'Intake',
  daily_edition_chain: 'Daily Edition',
  newsletter_chain: 'Weekly Newsletter',
  podcast_chain: 'Weekly Podcast',
  crawl_feeds: 'Crawl Feeds',
  preassess_stories: 'Pre-assess Stories',
  assess_stories: 'Assess Stories',
  select_stories: 'Select Stories',
  research_stories: 'Research Stories',
  publish_stories: 'Publish Stories',
  build_story_context: 'Story Context',
  research_pass: 'Research Passes',
  link_overviews: 'Link Overviews',
  build_glossary: 'Build Glossary',
  social_auto_post: 'Social Auto-Post',
  bluesky_update_metrics: 'Bluesky Update Metrics',
  mastodon_update_metrics: 'Mastodon Update Metrics',
  generate_newsletter: 'Generate Newsletter',
  publish_newsletter: 'Publish Newsletter',
  generate_uplifting_newsletter: `Generate ${BRAND.upliftingEdition} Newsletter`,
  publish_uplifting_newsletter: `Publish ${BRAND.upliftingEdition} Newsletter`,
  generate_podcast: 'Generate Podcast',
  publish_podcast: 'Publish Podcast',
  generate_uplifting_podcast: `Generate ${BRAND.upliftingEdition} Podcast`,
  publish_uplifting_podcast: `Publish ${BRAND.upliftingEdition} Podcast`,
  bluesky_weekly_post: 'Bluesky Weekly Post',
  poll_plunk_activity: 'Plunk Complaints',
  send_queued_confirmations: 'Send Queued Confirmations',
  publish_push_digest: 'Publish Weekly Push Digest',
  cleanup_old_stories: 'Clean Up Old Stories',
}

/**
 * A job's name for people. A job the server knows but this build does not (a new job reaching an
 * older admin bundle) is title-cased from its id rather than shown raw.
 */
export function jobDisplayName(jobName: string): string {
  return (JOB_DISPLAY_NAMES as Partial<Record<string, string>>)[jobName] ?? formatStatus(jobName)
}

/** Pipeline execution order for sorting jobs in the UI. */
export const JOB_PIPELINE_ORDER: JobName[] = [
  'intake_chain',
  'crawl_feeds',
  'preassess_stories',
  'assess_stories',
  'daily_edition_chain',
  'select_stories',
  'research_stories',
  'build_story_context',
  'research_pass',
  'publish_stories',
  'link_overviews',
  'build_glossary',
  'social_auto_post',
  'bluesky_update_metrics',
  'mastodon_update_metrics',
  'newsletter_chain',
  'generate_newsletter',
  'publish_newsletter',
  'generate_uplifting_newsletter',
  'publish_uplifting_newsletter',
  'podcast_chain',
  'generate_podcast',
  'generate_uplifting_podcast',
  'publish_podcast',
  'publish_uplifting_podcast',
  'bluesky_weekly_post',
  'poll_plunk_activity',
  'send_queued_confirmations',
  'publish_push_digest',
  'cleanup_old_stories',
]

/** Sorts jobs into pipeline order (Intake before Daily Edition, and so on); a job missing from it goes last. */
export function byPipelineOrder(a: { jobName: string }, b: { jobName: string }): number {
  const rank = (name: string) => {
    const i = (JOB_PIPELINE_ORDER as string[]).indexOf(name)
    return i === -1 ? Infinity : i
  }
  return rank(a.jobName) - rank(b.jobName)
}

const STATUS_LABELS: Partial<Record<string, string>> = {
  pre_analyzed: 'Pre',
}

export function formatStatus(status: string): string {
  if (STATUS_LABELS[status]) return STATUS_LABELS[status]
  return status
    .split('_')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ')
}

const currentYear = new Date().getFullYear()

/** Date only, no time. Omits year if current year. */
export function formatShortDate(dateStr: string | null, timeZone = 'UTC'): string {
  if (!dateStr) return '—'
  const date = new Date(dateStr)
  const opts: Intl.DateTimeFormatOptions = { month: 'short', day: 'numeric', timeZone }
  if (date.getFullYear() !== currentYear) opts.year = 'numeric'
  return date.toLocaleDateString('en-US', opts)
}

/** Date with time. Omits year if current year. */
export function formatDateWithTime(dateStr: string | null, timeZone = 'UTC'): string {
  if (!dateStr) return '—'
  const date = new Date(dateStr)
  const opts: Intl.DateTimeFormatOptions = {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  }
  if (date.getFullYear() !== currentYear) opts.year = 'numeric'
  return date.toLocaleDateString('en-US', opts)
}

/** Full date with time and year. For edit views; a public page passes the site's locale. */
export function formatDate(dateStr: string | null, timeZone = 'UTC', locale = 'en-US'): string {
  if (!dateStr) return '—'
  const date = new Date(dateStr)
  return date.toLocaleDateString(locale, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  })
}

/** Relative time string, e.g. "5m ago", "2h ago", "3d ago". */
export function formatRelativeTime(dateStr: string | null, timeZone = 'UTC'): string {
  if (!dateStr) return '—'
  const diffMs = Date.now() - new Date(dateStr).getTime()
  const diffMin = Math.floor(diffMs / 60_000)
  if (diffMin < 1) return 'just now'
  if (diffMin < 60) return `${diffMin}m ago`
  const diffHours = Math.floor(diffMin / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  const diffDays = Math.floor(diffHours / 24)
  if (diffDays < 30) return `${diffDays}d ago`
  return new Date(dateStr).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone })
}
