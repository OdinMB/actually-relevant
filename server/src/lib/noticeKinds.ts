/**
 * The catalog of owner-alert kinds (`.context/admin-notices.md`, "Push"): one entry per meaning a
 * notice can have, not per caller. Every `notify()` names its kind (`NoticeInput.kind`), so a caller
 * without a catalogued kind fails the typecheck; `noticeKinds.test.ts` checks that every kind still
 * has a caller. The push settings page lists the kinds by `group`, and a kind the owner has not
 * overridden (`services/noticePushSettings.ts`) pushes by its default here.
 */
import type { NoticeSeverity, NoticeSource } from '../services/adminNotices.js'

/** ntfy's priorities: 1 min, 2 low, 3 default, 4 high, 5 urgent. */
export type PushPriority = 1 | 2 | 3 | 4 | 5

export interface PushSetting {
  enabled: boolean
  priority: PushPriority
}

interface NoticeKindEntry {
  /** The settings page's section: a notice source's label. */
  group: NoticeSource
  /** Drives the default; the notice itself carries its own severity. */
  severity: NoticeSeverity
  label: string
  /** When it fires, for the settings page. */
  description: string
  defaultEnabled?: boolean
  defaultPriority?: PushPriority
}

export const NOTICE_KINDS = {
  // Jobs
  job_failed: {
    group: 'jobs',
    severity: 'warning',
    label: 'Job failed',
    description: "A job's run failed. Newsletter, podcast and signup jobs file it under their own source.",
  },
  job_interrupted: {
    group: 'jobs',
    severity: 'warning',
    label: 'Job interrupted',
    description: 'A restart or deploy cut a job off mid-run, and it is not resumed automatically.',
  },
  scheduler_start_failed: {
    group: 'jobs',
    severity: 'critical',
    label: 'Scheduler could not start',
    description: 'The scheduler failed to start several times in a row; no job runs until it does.',
  },
  scheduler_recovered: {
    group: 'jobs',
    severity: 'warning',
    label: 'Scheduler started after failures',
    description: 'The scheduler started after an earlier "could not start" alert.',
  },
  process_crash: {
    group: 'jobs',
    severity: 'critical',
    label: 'Server process crashed',
    description:
      'An unhandled error stopped the server process; Render restarts it. A crash loop pushes once a day while unseen; if the database is too slow to answer, each crash pushes.',
  },
  chain_review_waiting: {
    group: 'jobs',
    severity: 'info',
    label: 'Chain waits for review',
    description: 'A chain step set to Review has finished; the chain continues once you resume it on the Jobs page.',
  },
  cleanup_result: {
    group: 'jobs',
    severity: 'info',
    label: 'Old stories cleaned up',
    description: "The monthly cleanup's result.",
  },
  spend_warning: {
    group: 'jobs',
    severity: 'warning',
    label: 'Spending warning',
    description: "A month's spend passed its warning level, or is on pace to pass it.",
  },
  step_failing: {
    group: 'jobs',
    severity: 'warning',
    label: 'Step items failing',
    description:
      'A pipeline step failed on more than a fifth of what it took in its last run (story context, research passes, overview linking and upkeep, the glossary).',
  },
  overview_frozen: {
    group: 'jobs',
    severity: 'warning',
    label: 'Ongoing story frozen',
    description: 'An ongoing story was frozen by a burst of joining stories or by a review that asked to detach several.',
  },
  overview_recentered: {
    group: 'jobs',
    severity: 'info',
    label: 'Ongoing story re-centered',
    description: "Automation widened an ongoing story's charter and title.",
  },
  research_update_failed: {
    group: 'jobs',
    severity: 'warning',
    label: 'Research update failed',
    description: 'Research found a published story out of date and its rewrite failed the checks; the article is unchanged.',
  },

  // Newsletter (both editions share each kind; the title names the edition)
  newsletter_sent: {
    group: 'newsletter',
    severity: 'info',
    label: 'Issue sent',
    description: 'The weekly issue went out and was marked published.',
  },
  newsletter_already_sent: {
    group: 'newsletter',
    severity: 'info',
    label: 'Issue already sent',
    description: "The publish job found this week's issue already sent or published and sent nothing.",
  },
  newsletter_not_sent: {
    group: 'newsletter',
    severity: 'warning',
    label: 'Issue not sent',
    description: 'The publish job sent nothing: no issue, an issue not built, no test email, or no audience.',
  },
  newsletter_no_stories: {
    group: 'newsletter',
    severity: 'warning',
    label: 'No stories for the issue',
    description: 'The generate job found no stories for this week, so there is no issue.',
  },
  newsletter_uplifting_no_stories: {
    group: 'newsletter',
    severity: 'info',
    label: 'No Actually Uplifting issue',
    description: 'No uplifting story this week, so the Actually Uplifting edition skips it.',
  },

  // Podcast
  podcast_ready: {
    group: 'podcast',
    severity: 'info',
    label: 'Episode ready',
    description: "This week's episode is built and ready to check.",
  },
  podcast_waiting: {
    group: 'podcast',
    severity: 'info',
    label: 'Episode waiting for you',
    description: 'An episode in interactive mode waits for your step.',
  },
  podcast_published: {
    group: 'podcast',
    severity: 'info',
    label: 'Episode published',
    description: 'An episode went into the feed.',
  },
  podcast_short_week: {
    group: 'podcast',
    severity: 'info',
    label: 'No Actually Uplifting episode',
    description: 'Too few uplifting stories this week, so the Actually Uplifting show skips it.',
  },
  podcast_missed_week: {
    group: 'podcast',
    severity: 'warning',
    label: 'Missed week',
    description: "This week's episode was not published.",
  },
  podcast_config_incomplete: {
    group: 'podcast',
    severity: 'warning',
    label: 'Podcast configuration incomplete',
    description: 'A setting the enabled podcast jobs need is missing at server start.',
  },

  // Subscriptions
  signup_cap: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Signup cap reached',
    description: 'Confirmation emails reached the hourly cap; new signups queue.',
  },
  signup_queue_stalled: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Queued signups not sent',
    description: 'Signups queue while the job that sends their confirmation emails is not running.',
  },
  signup_queue_expired: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Queued signups expired',
    description: 'Queued signups waited too long and were removed unsent.',
  },
  signup_queue_refused: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Queued confirmations refused',
    description: 'Plunk refused queued confirmation emails; the signups were kept.',
  },
  signup_returning_check_failed: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Returning reader got no email',
    description: "A returning reader signed up again and Plunk's check failed, so no confirmation email went out.",
  },
  signup_confirm_plunk_failed: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Confirmed reader not in Plunk',
    description: 'A reader confirmed, but subscribing them in Plunk failed.',
  },
  edition_switch_link_broken: {
    group: 'subscriptions',
    severity: 'warning',
    label: 'Edition switch link broken',
    description: "A reader opened an issue's edition switch link that Plunk had not filled in.",
  },
  newsletter_signup: {
    group: 'subscriptions',
    severity: 'info',
    label: 'Newsletter registration',
    description: 'A reader confirmed their newsletter subscription. The push names only the edition they chose; at most 20 push a day.',
    // The owner asked for this ping, so it starts on, unlike the other info kinds
    defaultEnabled: true,
    defaultPriority: 2,
  },

  // Plunk
  plunk_complaint: {
    group: 'plunk',
    severity: 'critical',
    label: 'Spam complaint',
    description: 'A recipient marked an email as spam. One more can get the Plunk project disabled.',
  },
  plunk_bounce: {
    group: 'plunk',
    severity: 'warning',
    label: 'Permanent bounce',
    description: 'An email bounced permanently.',
  },

  // Feedback
  reader_feedback: {
    group: 'feedback',
    severity: 'info',
    label: 'Reader feedback',
    description: 'A reader sent feedback or reported an error. The push names only the category and the story; at most 10 push a day.',
    // The owner asked for this ping, so it starts on, unlike the other info kinds
    defaultEnabled: true,
    defaultPriority: 3,
  },
} as const satisfies Record<string, NoticeKindEntry>

export type NoticeKind = keyof typeof NOTICE_KINDS

/** The kinds in catalog order, which is the settings page's order within a group. */
export const NOTICE_KIND_IDS = Object.keys(NOTICE_KINDS) as NoticeKind[]

export function isNoticeKind(value: unknown): value is NoticeKind {
  return typeof value === 'string' && Object.hasOwn(NOTICE_KINDS, value)
}

const SEVERITY_DEFAULTS: Record<NoticeSeverity, PushSetting> = {
  critical: { enabled: true, priority: 5 },
  warning: { enabled: true, priority: 4 },
  info: { enabled: false, priority: 3 },
}

/** The push a severity gets by default; also the fallback for a kind outside the catalog. */
export function severityDefault(severity: NoticeSeverity): PushSetting {
  return { ...SEVERITY_DEFAULTS[severity] }
}

/** A kind's push without an override: its severity's default, unless its entry sets its own. */
export function kindDefault(kind: NoticeKind): PushSetting {
  const entry: NoticeKindEntry = NOTICE_KINDS[kind]
  const base = SEVERITY_DEFAULTS[entry.severity]
  return { enabled: entry.defaultEnabled ?? base.enabled, priority: entry.defaultPriority ?? base.priority }
}
