/**
 * The catalog of owner-alert kinds (`.context/admin-notices.md`, "Push"): one entry per meaning a
 * notice can have, not per caller. Every `notify()` names its kind and gives the fill that kind's push
 * template takes (`NoticeInput`), so a caller without a catalogued kind, or without its fill, fails
 * the typecheck; `noticeKinds.test.ts` checks that every kind still has a caller. The push settings
 * page lists the kinds by `group`, and a kind the owner has not overridden
 * (`services/noticePushSettings.ts`) pushes by its defaults here.
 *
 * What a push may say is decided here, by construction: its title and message are its kind's
 * template, filled only from numbers and code-defined names (`PushFill`). No text a caller, a reader
 * or a model produced (a story title, an error, an address) can reach ntfy; the stored notice keeps
 * its own title and message for the admin.
 */
import type { FeedbackCategory, NewsletterEdition, PodcastEdition } from '@prisma/client'
import { config } from '../config.js'
import { ALL_SPEND, EDITOR_RESEARCH, jobDisplayName, spendScopeName, type SpendScope } from '../jobs/jobDisplayName.js'
import { JOB_NAMES, type JobName } from '../jobs/jobNames.js'
import { FEEDBACK_CATEGORY_LABELS } from '../schemas/feedback.js'
import type { NoticeSource } from '../services/adminNotices.js'

/** ntfy's priorities: 1 min, 2 low, 3 default, 4 high, 5 urgent (never used here: `MAX_PRIORITY`). Only 3 and above make a sound. */
export type PushPriority = 1 | 2 | 3 | 4 | 5

/** One by one as it happens, or counted in the week's one digest notification (`bundled`). */
export type PushDelivery = 'now' | 'bundled'

export const PUSH_DELIVERIES = ['now', 'bundled'] as const satisfies readonly PushDelivery[]

/** The highest priority a bundled kind (the weekly digest), a kind the public can raise, and every early ping and milestone push at. */
export const QUIET_PRIORITY = 2

export interface PushSetting {
  enabled: boolean
  priority: PushPriority
  delivery: PushDelivery
}

/** A name from a fixed list in the code: a push may print it, and the weekly digest splits a kind's count by it. */
export type PushName = JobName | NewsletterEdition | PodcastEdition | FeedbackCategory | SpendScope

/** Who raised a good-news event: a reader, or one of our own accounts (left out of every count). */
export type PushWho = 'reader' | 'staff'

/** Whether a spending level was passed or is on pace to be. */
type SpendState = 'pace' | 'passed'

/**
 * Everything a push template may be filled from: numbers and the code-defined literals above. A field
 * typed `string` is not one of them, so a fill can never carry runtime text.
 */
export type PushFill = { readonly [field: string]: number | PushName | PushWho | SpendState | undefined }

export interface PushText {
  title: string
  message: string
}

/**
 * A template whose fill holds only what `PushFill` allows; for any other fill, a type that is no
 * template, so its catalog entry fails the typecheck. (A plain `F extends PushFill` bound would not
 * hold: a fill typed `{ name?: string }` passes it.)
 */
type CheckedTemplate<F> = [F] extends [PushFill] ? (fill: F) => PushText : { fillError: 'a push fill holds only numbers and code-defined names' }

/** A kind's push template over its fill; the guard is its return type (`CheckedTemplate`). */
function pushTemplate<F>(template: (fill: F) => PushText): CheckedTemplate<F>
function pushTemplate(template: (fill: never) => PushText): (fill: never) => PushText {
  return template
}

/** A template that takes no fill: the same words every time. */
const fixed = (title: string, message: string) => (): PushText => ({ title, message })

/** The second edition's name, from the site profile: the catalog's labels and pushes name it, never a literal. */
const UPLIFTING: string = config.site.upliftingEditionName

const EDITION_LABELS: Record<NewsletterEdition | PodcastEdition, string> = { full: config.site.name, uplifting: UPLIFTING }

/** Every name a push may print, with its label; the weekly digest reads its stored names back through it. */
const NAME_LABELS: ReadonlyMap<string, string> = new Map([
  ...JOB_NAMES.map(job => [job, jobDisplayName(job)] as const),
  ...Object.entries(EDITION_LABELS),
  ...Object.entries(FEEDBACK_CATEGORY_LABELS),
  ...[ALL_SPEND, EDITOR_RESEARCH].map(scope => [scope, spendScopeName(scope)] as const),
])

/** The label of a code-defined name; null for a string that is none (a digest key stored before a rename). */
export function pushNameLabel(name: string): string | null {
  return NAME_LABELS.get(name) ?? null
}

const label = (name: PushName): string => NAME_LABELS.get(name) ?? name

/** "Job failed: Crawl Feeds", or "Job failed" without a known job. */
const named = (title: string, name: PushName | undefined) => (name ? `${title}: ${label(name)}` : title)

/** A good-news kind's pings: each of its first `earlyPings` events, then each milestone, once (`services/noticeGoodNews.ts`). */
interface GoodNews {
  earlyPings: number
  /** "Newsletter registration #3": the count only, never who. */
  early: (n: number) => PushText
  /** "100 newsletter registrations". */
  milestone: (n: number) => PushText
}

interface NoticeKindEntry {
  /** The settings page's section: a notice source's label. */
  group: NoticeSource
  label: string
  /** When it fires, for the settings page. */
  description: string
  /** The default priority; a public kind's stays at `QUIET_PRIORITY` or lower. */
  priority: PushPriority
  /** The default delivery; bundled only at `QUIET_PRIORITY` or lower. */
  delivery: PushDelivery
  /** A public request (a signup, a confirmation, a footer link, the feedback form) can raise it: never above `QUIET_PRIORITY`. */
  public?: true
  goodNews?: GoodNews
  /** The push's title and message; the only text a push or the weekly digest ever carries for this kind. */
  push: (fill: never) => PushText
}

const count = (n: number) => n.toLocaleString('en-US')

export const NOTICE_KINDS = {
  // Jobs
  job_failed: {
    group: 'jobs',
    label: 'Job failed',
    description: "A job's run failed. Newsletter, podcast and signup jobs file it under their own source.",
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name?: JobName }) => ({ title: named('Job failed', name), message: 'Its error is on the admin page.' })),
  },
  job_interrupted: {
    group: 'jobs',
    label: 'Job interrupted',
    description: 'A restart or deploy cut a job off mid-run, and it is not resumed automatically.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name?: JobName }) => ({
      title: named('Job interrupted', name),
      message: 'A restart or deploy cut it off. Details on the Jobs page.',
    })),
  },
  scheduler_start_failed: {
    group: 'jobs',
    label: 'Scheduler could not start',
    description: 'The scheduler failed to start several times in a row; no job runs until it does.',
    priority: 3,
    delivery: 'now',
    push: fixed('Scheduler could not start', 'No job runs until it starts; it keeps retrying.'),
  },
  scheduler_recovered: {
    group: 'jobs',
    label: 'Scheduler started after failures',
    description: 'The scheduler started after an earlier "could not start" alert.',
    priority: 1,
    delivery: 'bundled',
    push: fixed('Scheduler started after failures', 'Jobs run again.'),
  },
  process_crash: {
    group: 'jobs',
    label: 'Server process crashed',
    description:
      'An unhandled error stopped the server process; Render restarts it. A crash loop pushes once a day while unseen; if the database is too slow to answer, each crash pushes.',
    priority: 3,
    delivery: 'now',
    push: fixed('Server process crashed', 'Render restarts it. Details on the Jobs page.'),
  },
  chain_review_waiting: {
    group: 'jobs',
    label: 'Chain waits for review',
    description: 'A chain step set to Review has finished; the chain continues once you resume it on the Jobs page.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name?: JobName }) => ({ title: named('Chain waits for review', name), message: 'Continue it from the Jobs page.' })),
  },
  cleanup_result: {
    group: 'jobs',
    label: 'Old stories cleaned up',
    description: "The monthly cleanup's result.",
    priority: 1,
    delivery: 'bundled',
    push: fixed('Old stories cleaned up', 'The result is on the Notices page.'),
  },
  spend_warning: {
    group: 'jobs',
    label: 'Spending warning',
    description: "A month's spend passed its warning level, or is on pace to pass it.",
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name, state, levelUsd }: { name?: JobName | SpendScope; state: SpendState; levelUsd: number }) => ({
      title: `${name ? label(name) : 'Spending'} ${state === 'passed' ? 'passed' : 'is on pace to pass'} $${count(levelUsd)} this month`,
      message: 'Nothing stops on cost. Details on the Spending page.',
    })),
  },
  step_failing: {
    group: 'jobs',
    label: 'Step items failing',
    description:
      'A pipeline step failed on more than a fifth of what it took in its last run (story context, research passes, overview linking and upkeep, the glossary).',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name, failed, of }: { name?: JobName; failed: number; of: number }) => ({
      title: named('Step failing', name),
      message: `${count(failed)} of ${count(of)} failed in the last run.`,
    })),
  },
  overview_frozen: {
    group: 'jobs',
    label: 'Ongoing story frozen',
    description: 'An ongoing story was frozen by a burst of joining stories or by a review that asked to detach several.',
    priority: 2,
    delivery: 'now',
    push: fixed('Ongoing story frozen', 'Its review and details are on its admin page.'),
  },
  overview_recentered: {
    group: 'jobs',
    label: 'Ongoing story re-centered',
    description: "Automation widened an ongoing story's charter and title.",
    priority: 1,
    delivery: 'bundled',
    push: fixed('Ongoing story re-centered', 'Check its new charter on its admin page.'),
  },
  research_update_failed: {
    group: 'jobs',
    label: 'Research update failed',
    description: 'Research found a published story out of date and its rewrite failed the checks; the article is unchanged.',
    priority: 2,
    // One per story, several a run: counted in the weekly digest unless set to "now"
    delivery: 'bundled',
    push: fixed('Research update failed', "A story's rewrite failed its checks; the article is unchanged."),
  },

  // Newsletter (both editions share each kind; the push names the edition)
  newsletter_sent: {
    group: 'newsletter',
    label: 'Issue sent',
    description: 'The weekly issue went out and was marked published.',
    priority: 1,
    delivery: 'bundled',
    push: pushTemplate(({ name }: { name: NewsletterEdition }) => ({ title: named('Issue sent', name), message: 'The weekly issue went out.' })),
  },
  newsletter_already_sent: {
    group: 'newsletter',
    label: 'Issue already sent',
    description: "The publish job found this week's issue already sent or published and sent nothing.",
    priority: 1,
    delivery: 'bundled',
    push: pushTemplate(({ name }: { name: NewsletterEdition }) => ({ title: named('Issue already sent', name), message: 'The publish job sent nothing.' })),
  },
  newsletter_not_sent: {
    group: 'newsletter',
    label: 'Issue not sent',
    description: 'The publish job sent nothing: no issue, an issue not built, no test email, or no audience.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name: NewsletterEdition }) => ({ title: named('Issue not sent', name), message: 'The reason is on the Notices page.' })),
  },
  newsletter_no_stories: {
    group: 'newsletter',
    label: 'No stories for the issue',
    description: 'The generate job found no stories for this week, so there is no issue.',
    priority: 2,
    delivery: 'now',
    push: fixed("No stories for this week's issue", 'Check the Jobs page: crawl, assess, publish.'),
  },
  newsletter_uplifting_no_stories: {
    group: 'newsletter',
    label: `No ${UPLIFTING} issue`,
    description: `No uplifting story this week, so the ${UPLIFTING} edition skips it.`,
    priority: 1,
    delivery: 'bundled',
    push: fixed(`No ${UPLIFTING} issue this week`, 'No uplifting stories; nothing needs doing.'),
  },

  // Podcast
  podcast_ready: {
    group: 'podcast',
    label: 'Episode ready',
    description: "This week's episode is built and ready to check.",
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name: PodcastEdition }) => ({ title: named('Episode ready', name), message: 'Check it on its admin page.' })),
  },
  podcast_waiting: {
    group: 'podcast',
    label: 'Episode waiting for you',
    description: 'An episode in interactive mode waits for your step.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name: PodcastEdition }) => ({ title: named('Episode waiting for you', name), message: 'Its next step is yours.' })),
  },
  podcast_published: {
    group: 'podcast',
    label: 'Episode published',
    description: 'An episode went into the feed.',
    priority: 1,
    delivery: 'bundled',
    push: pushTemplate(({ name }: { name: PodcastEdition }) => ({ title: named('Episode published', name), message: 'It is in the feed.' })),
  },
  podcast_short_week: {
    group: 'podcast',
    label: `No ${UPLIFTING} episode`,
    description: `Too few uplifting stories this week, so the ${UPLIFTING} show skips it.`,
    priority: 1,
    delivery: 'bundled',
    push: fixed(`No ${UPLIFTING} episode this week`, 'Too few uplifting stories; nothing needs doing.'),
  },
  podcast_missed_week: {
    group: 'podcast',
    label: 'Missed week',
    description: "This week's episode was not published.",
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ name }: { name: PodcastEdition }) => ({ title: named('Missed week', name), message: 'The reason is on the Notices page.' })),
  },
  podcast_config_incomplete: {
    group: 'podcast',
    label: 'Podcast configuration incomplete',
    description: 'A setting the enabled podcast jobs need is missing at server start.',
    priority: 2,
    delivery: 'now',
    push: fixed('Podcast configuration incomplete', 'The enabled podcast jobs block until it is set.'),
  },

  // Subscriptions
  signup_cap: {
    group: 'subscriptions',
    label: 'Signup cap reached',
    description: 'Confirmation emails reached the hourly cap; new signups queue.',
    priority: 2,
    delivery: 'now',
    public: true,
    push: pushTemplate(({ waiting }: { waiting: number }) => ({
      title: 'Signup cap reached',
      message: `${count(waiting)} signups wait; they go out oldest first.`,
    })),
  },
  signup_queue_stalled: {
    group: 'subscriptions',
    label: 'Queued signups not sent',
    description: 'Signups queue while the job that sends their confirmation emails is not running.',
    priority: 2,
    delivery: 'now',
    public: true,
    push: pushTemplate(({ waiting }: { waiting: number }) => ({
      title: 'Queued signups not sent',
      message: `${count(waiting)} wait; the job that sends them is not running.`,
    })),
  },
  signup_queue_expired: {
    group: 'subscriptions',
    label: 'Queued signups expired',
    description: 'Queued signups waited too long and were removed unsent.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ count: n }: { count: number }) => ({ title: 'Queued signups expired', message: `${count(n)} removed unsent.` })),
  },
  signup_queue_refused: {
    group: 'subscriptions',
    label: 'Queued confirmations refused',
    description: 'Plunk refused queued confirmation emails; the signups were kept.',
    priority: 2,
    delivery: 'now',
    push: pushTemplate(({ count: n }: { count: number }) => ({
      title: 'Queued confirmations refused',
      message: `Plunk refused ${count(n)}; the signups were kept.`,
    })),
  },
  signup_returning_check_failed: {
    group: 'subscriptions',
    label: 'Returning reader got no email',
    description: "A returning reader signed up again and Plunk's check failed, so no confirmation email went out.",
    priority: 2,
    delivery: 'now',
    public: true,
    push: fixed('Returning reader got no email', "Plunk's check failed. Details on the Notices page."),
  },
  signup_confirm_plunk_failed: {
    group: 'subscriptions',
    label: 'Confirmed reader not in Plunk',
    description: 'A reader confirmed, but subscribing them in Plunk failed.',
    priority: 2,
    delivery: 'now',
    public: true,
    push: fixed('Confirmed reader not in Plunk', 'Subscribing them in Plunk failed. Details on the Notices page.'),
  },
  edition_switch_link_broken: {
    group: 'subscriptions',
    label: 'Edition switch link broken',
    description: "A reader opened an issue's edition switch link that Plunk had not filled in.",
    priority: 2,
    delivery: 'now',
    public: true,
    push: fixed('Edition switch link broken', 'Plunk did not fill in a footer link.'),
  },
  newsletter_signup: {
    group: 'subscriptions',
    label: 'Newsletter registration',
    description:
      'A reader confirmed their newsletter subscription. The first 10 and each milestone (25, 50, 100, …) push at 2 whatever the priority says; the rest go by the setting below. At most 20 push a day.',
    priority: 1,
    delivery: 'bundled',
    public: true,
    goodNews: {
      earlyPings: 10,
      early: n => ({ title: `Newsletter registration #${count(n)}`, message: 'A reader confirmed their subscription.' }),
      milestone: n => ({ title: `${count(n)} newsletter registrations`, message: 'A milestone: that many readers have confirmed.' }),
    },
    push: pushTemplate(({ name }: { name?: NewsletterEdition; who: PushWho }) => ({
      title: 'Newsletter registration',
      message: name ? `A reader chose ${label(name)}.` : 'A reader confirmed their subscription.',
    })),
  },

  // Plunk
  plunk_complaint: {
    group: 'plunk',
    label: 'Spam complaint',
    description: 'A recipient marked an email as spam. One more can get the Plunk project disabled.',
    priority: 3,
    delivery: 'now',
    push: fixed('Spam complaint', 'One more can get the Plunk project disabled.'),
  },
  plunk_bounce: {
    group: 'plunk',
    label: 'Permanent bounce',
    description: 'An email bounced permanently.',
    priority: 2,
    // Each bounce is its own notice, and one send can bring several: counted in the weekly digest unless set to "now"
    delivery: 'bundled',
    push: fixed('Permanent bounce', 'An email bounced permanently.'),
  },

  // Feedback
  reader_feedback: {
    group: 'feedback',
    label: 'Reader feedback',
    description:
      'A reader sent feedback or reported an error. The first 10 and each milestone (25, 50, 100, …) push at 2 whatever the priority says; the rest go by the setting below. At most 10 push a day.',
    priority: 1,
    delivery: 'bundled',
    public: true,
    goodNews: {
      earlyPings: 10,
      early: n => ({ title: `Reader feedback #${count(n)}`, message: 'Read it on the Feedback page.' }),
      milestone: n => ({ title: `${count(n)} feedback messages from readers`, message: 'A milestone. Read them on the Feedback page.' }),
    },
    push: pushTemplate(({ name }: { name: FeedbackCategory; who: PushWho }) => ({
      title: named('Reader feedback', name),
      message: 'Read it on the Feedback page.',
    })),
  },
} as const satisfies Record<string, NoticeKindEntry>

export type NoticeKind = keyof typeof NOTICE_KINDS

/** The kinds in catalog order, which is the settings page's and the weekly digest's order. */
export const NOTICE_KIND_IDS = Object.keys(NOTICE_KINDS) as NoticeKind[]

export function isNoticeKind(value: unknown): value is NoticeKind {
  return typeof value === 'string' && Object.hasOwn(NOTICE_KINDS, value)
}

type TemplateArgs<K extends NoticeKind> = Parameters<(typeof NOTICE_KINDS)[K]['push']>

/** The fill a kind's push template takes; `undefined` for a template with fixed words. */
export type PushFillOf<K extends NoticeKind> = TemplateArgs<K> extends [infer F] ? F : undefined

/** The kinds with early pings and milestones. */
export type GoodNewsKind = { [K in NoticeKind]: (typeof NOTICE_KINDS)[K] extends { goodNews: GoodNews } ? K : never }[NoticeKind]

/** Method syntax on purpose: each template's own fill is checked where its notice is built (`NoticeInput`), so here any template takes the notice's fill. */
interface AnyTemplate {
  push(fill: PushFill): PushText
}

/** A notice's push text: its kind's template over its fill. The only text a push or the weekly digest carries. */
export function pushTextOf(kind: NoticeKind, fill: PushFill | undefined): PushText {
  const entry: AnyTemplate = NOTICE_KINDS[kind]
  return entry.push(fill ?? {})
}

/** Whether a kind has early pings and milestones. */
export function isGoodNewsKind(kind: NoticeKind): kind is GoodNewsKind {
  const entry: NoticeKindEntry = NOTICE_KINDS[kind]
  return entry.goodNews !== undefined
}

/** The ping for a good-news threshold reached: "#3" up to the kind's early pings, a milestone above them. */
export function goodNewsText(kind: GoodNewsKind, reached: number): PushText {
  const { earlyPings, early, milestone } = NOTICE_KINDS[kind].goodNews
  return reached > earlyPings ? milestone(reached) : early(reached)
}

export function isPublicKind(kind: NoticeKind): boolean {
  const entry: NoticeKindEntry = NOTICE_KINDS[kind]
  return entry.public === true
}

/** The loudest any kind may push: nothing at 5 ("urgent") on this side project. */
export const MAX_PRIORITY = 4

/** The loudest a kind may push: `QUIET_PRIORITY` for one the public can raise, else `MAX_PRIORITY`. */
export function maxPriorityOf(kind: NoticeKind): PushPriority {
  return isPublicKind(kind) ? QUIET_PRIORITY : MAX_PRIORITY
}

/** A kind's push without an override: on, at its entry's priority and delivery. */
export function kindDefault(kind: NoticeKind): PushSetting {
  const { priority, delivery }: NoticeKindEntry = NOTICE_KINDS[kind]
  return { enabled: true, priority, delivery }
}
