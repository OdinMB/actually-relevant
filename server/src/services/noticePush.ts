/**
 * Whether and how an owner alert goes out as a push (`.context/admin-notices.md`, "Push"), the third
 * step of `notify()`: the decision (the kind's setting, the claim on the notice, the noise rule, a
 * slot under the daily cap in `noticePushDays.ts`), then the ntfy publish. Also the settings page's
 * status and the test push.
 *
 * Never throws and never waits long (`lib/ntfy.ts` bounds the publish), so `notify()` keeps its
 * contract. A database error falls back on the setting last read, an unclaimed push and an in-process
 * count, so an alert raised while the database is down still reaches the owner. A crash's decision has
 * a deadline (`pushDeadline`), so a hanging database cannot hold its push past it either.
 */
import { config } from '../config.js'
import { beforeDeadline, DeadlineExceededError } from '../lib/deadline.js'
import { createLogger } from '../lib/logger.js'
import { isNoticeKind, severityDefault, type NoticeKind, type PushPriority, type PushSetting } from '../lib/noticeKinds.js'
import { publishNtfy, type NtfyPush, type PublishResult } from '../lib/ntfy.js'
import { BadRequestError } from '../utils/errors.js'
import { claimNoticePush, releaseNoticePush, type NoticeInput, type PushClaim } from './adminNotices.js'
import { cachedPushSettingFor, pushSettingFor } from './noticePushSettings.js'
import { claimPushPause, readPushDay, recordPushFailure, takePushSlot } from './noticePushDays.js'

const log = createLogger('notice-push')

const PAUSED: NtfyPush = {
  title: 'Push paused until tomorrow (UTC)',
  message: `${config.notices.push.dailyCap} pushes went out today, the daily limit. Notices are still recorded on the Notices page, and critical ones still push; the rest resume at midnight UTC.`,
  severity: 'warning',
  priority: 4,
  link: '/admin/notices',
}

const TEST: NtfyPush = {
  title: 'Test notification',
  message: 'Push notifications from Actually Relevant reach this device.',
  severity: 'info',
  priority: 3,
  link: '/admin/notices/push',
}

/**
 * Kinds whose push decision has a deadline: a crash is raised as the process dies, 3 s before it
 * exits (`lib/processErrors.ts`), and a hanging database must not use them up before the publish.
 */
const DEADLINE_KINDS: ReadonlySet<string> = new Set<NoticeKind>(['process_crash'])

/**
 * The deadline (milliseconds since the epoch) for a notice's push decision, recording included, which
 * `notify()` starts from: `crashDecisionMs` from `now` for a crash, none for any other kind.
 */
export function pushDeadline(kind: string, now = Date.now()): number | null {
  return DEADLINE_KINDS.has(kind) ? now + config.notices.push.crashDecisionMs : null
}

/** The setting without asking the database: as this process last read it, else the default; a kind outside the catalog by its severity. */
function settingWithoutDatabase({ kind, severity }: NoticeInput): PushSetting {
  return isNoticeKind(kind) ? cachedPushSettingFor(kind) : severityDefault(severity)
}

/** The kind's setting; the one last read when the database cannot answer, its severity's for a kind outside the catalog. */
async function settingFor(input: NoticeInput): Promise<PushSetting> {
  const { kind } = input
  if (!isNoticeKind(kind)) {
    log.warn({ kind: String(kind) }, 'unknown notice kind: pushing by its severity')
    return severityDefault(input.severity)
  }
  try {
    return await pushSettingFor(kind)
  } catch (err) {
    log.warn({ err, kind }, 'push settings unavailable: using the setting last read')
    return settingWithoutDatabase(input)
  }
}

/** Claim the notice's push: the claim, 'refused' within the noise rule, or null when it cannot be made (push unclaimed). */
async function claim(noticeId: string): Promise<PushClaim | 'refused' | null> {
  try {
    return (await claimNoticePush(noticeId, config.notices.push.repushAfterHours)) ?? 'refused'
  } catch (err) {
    log.warn({ err }, 'could not claim the push: pushing unclaimed')
    return null
  }
}

/** Give back a claim the cap turned away, so the notice's next repeat can push; best effort. */
async function release(pushClaim: PushClaim): Promise<void> {
  try {
    await releaseNoticePush(pushClaim)
  } catch (err) {
    log.warn({ err }, 'could not release the push claim')
  }
}

/** Publish; a failure is logged and kept on today's row for the settings page. */
async function publish(push: NtfyPush, kind: string, now: Date): Promise<PublishResult> {
  const result = await publishNtfy(push)
  if (!result.ok) {
    log.warn({ reason: result.reason, kind }, 'push failed')
    await recordPushFailure(result.reason, now)
  }
  return result
}

function noticePush(input: NoticeInput, priority: PushPriority): NtfyPush {
  return { title: input.title, message: input.message, severity: input.severity, priority, link: input.link }
}

/**
 * The push decision: the kind's setting, the claim (noise rule), a slot under the cap. The push to
 * publish (the notice, or the day's one pause message), or null for none. Past the daily cap only
 * critical notices get a slot; the first other notice turned away gives its claim back and returns
 * the pause message. Reader feedback also stops at its own smaller cap.
 */
async function decide(input: NoticeInput, noticeId: string | null, now: Date): Promise<NtfyPush | null> {
  const setting = await settingFor(input)
  if (!setting.enabled) return null
  const pushClaim = noticeId ? await claim(noticeId) : null
  if (pushClaim === 'refused') return null

  const slot = { critical: input.severity === 'critical', feedback: input.kind === 'reader_feedback' }
  if (await takePushSlot(now, slot)) return noticePush(input, setting.priority)
  if (pushClaim) await release(pushClaim)
  if (await claimPushPause(now)) return PAUSED
  log.debug({ kind: input.kind }, 'push skipped: daily cap reached')
  return null
}

/** The push when the decision missed its deadline: the notice by the setting last read, without waiting for the claim or the cap. */
function pushWithoutDatabase(input: NoticeInput): NtfyPush | null {
  log.warn({ kind: input.kind }, 'the database did not answer in time: pushing by the setting last read')
  const setting = settingWithoutDatabase(input)
  return setting.enabled ? noticePush(input, setting.priority) : null
}

export interface PushOptions {
  /** The decision's deadline (`pushDeadline`); past it the notice pushes by the setting last read. */
  deadline?: number | null
  now?: Date
}

/**
 * Push a notice just recorded as `noticeId` (null when recording failed or ran out of time). Without
 * a topic, for a kind switched off, or for a notice pushed within `repushAfterHours` and still unseen,
 * nothing goes out; past the daily cap, see `decide`. With a deadline, a decision still waiting on the
 * database then is dropped and the notice publishes by the setting last read; the steps it started
 * finish in the background.
 */
export async function pushNotice(input: NoticeInput, noticeId: string | null, { deadline = null, now = new Date() }: PushOptions = {}): Promise<void> {
  try {
    if (!config.notices.push.topic) return
    const push = await beforeDeadline(decide(input, noticeId, now), deadline).catch((err: unknown) => {
      if (err instanceof DeadlineExceededError) return pushWithoutDatabase(input)
      throw err
    })
    if (push) await publish(push, input.kind, now)
  } catch (err) {
    log.warn({ err, kind: input.kind }, 'push failed unexpectedly')
  }
}

/** The settings page's test push: past settings, claim and cap; its failure is recorded like any other. */
export async function sendTestPush(now = new Date()): Promise<PublishResult> {
  if (!config.notices.push.topic) throw new BadRequestError('Push is not configured: set NTFY_TOPIC and NTFY_TOKEN on the API service.')
  return publish(TEST, 'test', now)
}

export interface PushStatus {
  /** A topic is set; the topic and token themselves are never returned. */
  configured: boolean
  /** Today's pushes against the cap; critical pushes can take `sent` past `limit`. */
  cap: { sent: number; limit: number }
  lastFailure: { at: Date; reason: string } | null
}

/** Whether push is set up, today's count against the cap, and the newest failure within a week. */
export async function pushStatus(now = new Date()): Promise<PushStatus> {
  const { topic, dailyCap } = config.notices.push
  const { sent, lastFailure } = await readPushDay(now)
  return { configured: Boolean(topic), cap: { sent, limit: dailyCap }, lastFailure }
}
