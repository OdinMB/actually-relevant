import axios from 'axios'
import { config } from '../config.js'
import { createLogger } from './logger.js'
import { jobNameFill } from '../jobs/jobNames.js'
import { recordNotice, type NoticeInput, type NoticeOf, type NoticeSource, type RecordOptions } from '../services/adminNotices.js'
import { pushDeadline, pushNotice } from '../services/noticePush.js'
import { beforeDeadline, DeadlineExceededError } from './deadline.js'

const log = createLogger('notify')

/**
 * The one entry point for owner alerts (ADR-0028): record the notice in the admin, then, side by
 * side, forward it to WEBHOOK_URL when one is set and push it through ntfy when its kind pushes
 * (`services/noticePush.ts`). The steps fail independently and none throws, so an alert sent while
 * the database is down still reaches the webhook and the push, and a slow webhook never delays the push.
 * A crash's recording and push decision share one short deadline (`pushDeadline`): a hanging database
 * cannot hold its push past it.
 */
export async function notify(input: NoticeInput, options: RecordOptions = {}): Promise<void> {
  const deadline = pushDeadline(input.kind)
  let noticeId: string | null = null
  try {
    const recorded = await beforeDeadline(recordNotice(input, options), deadline)
    // An insert-only repeat that was skipped is no new event: it is neither forwarded nor pushed again.
    if (!recorded) return
    noticeId = recorded.id
  } catch (err) {
    if (err instanceof DeadlineExceededError) log.warn({ kind: input.kind }, 'recording the notice is slow: going on without waiting for it')
    else log.error({ err, source: input.source, title: input.title }, 'failed to record admin notice')
  }
  await Promise.all([postWebhook(input), pushNotice(input, noticeId, { deadline }).catch(err => log.warn({ err, kind: input.kind }, 'push step threw'))])
}

/** Post to WEBHOOK_URL; silent without it, and a failed post is logged, never thrown. */
async function postWebhook(input: NoticeInput): Promise<void> {
  const url = config.notices.webhookUrl
  if (!url) return

  const open = input.link ? `\nOpen: ${config.clientUrl}${input.link}` : ''
  const payload = {
    content: `**${input.title}**\n${input.message}${open}`,
    text: `${input.title}\n${input.message}${open}`,
    title: input.title,
    message: input.message,
    source: input.source,
    severity: input.severity,
    timestamp: new Date().toISOString(),
  }
  try {
    await axios.post(url, payload, { timeout: 5000, maxContentLength: 1 * 1024 * 1024 })
  } catch (err) {
    log.warn({ err, source: input.source, title: input.title }, 'failed to send webhook notification')
  }
}

/** Jobs whose failures are filed under their product rather than under Jobs, with that product's admin page. */
const JOB_FAILURE_HOMES: Record<string, { source: NoticeSource; link: string }> = {
  generate_newsletter: { source: 'newsletter', link: '/admin/newsletters' },
  publish_newsletter: { source: 'newsletter', link: '/admin/newsletters' },
  generate_uplifting_newsletter: { source: 'newsletter', link: '/admin/newsletters' },
  publish_uplifting_newsletter: { source: 'newsletter', link: '/admin/newsletters' },
  generate_podcast: { source: 'podcast', link: '/admin/podcasts' },
  publish_podcast: { source: 'podcast', link: '/admin/podcasts' },
  generate_uplifting_podcast: { source: 'podcast', link: '/admin/podcasts' },
  publish_uplifting_podcast: { source: 'podcast', link: '/admin/podcasts' },
  send_queued_confirmations: { source: 'subscriptions', link: '/admin/subscribers' },
}

/** The notice for a failed job run: one row per job, reopened by each new failure; its push names only a job the server knows. */
export function jobFailureNotice(jobName: string, error: string): NoticeOf<'job_failed'> {
  const home = JOB_FAILURE_HOMES[jobName] ?? { source: 'jobs', link: '/admin/jobs' }
  return {
    source: home.source,
    severity: 'warning',
    kind: 'job_failed',
    title: `Job ${jobName} failed`,
    message: error,
    link: home.link,
    dedupeKey: `job-failure:${jobName}`,
    pushFill: jobNameFill(jobName),
  }
}
