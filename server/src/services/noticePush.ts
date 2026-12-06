/**
 * Whether and how an owner alert goes out as a push (`.context/admin-notices.md`, "Push"), the third
 * step of `notify()`: the kind's setting, the claim on the notice (the noise rule), a slot under the
 * daily cap (`noticePushDays.ts`), then the ntfy publish. Also the settings page's status and the
 * test push.
 *
 * Never throws and never waits long (`lib/ntfy.ts` bounds the publish), so `notify()` keeps its
 * contract. A database error falls back on the kind's default, an unclaimed push and an in-process
 * count, so an alert raised while the database is down still reaches the owner. A crash push asks the
 * database nothing at all (`pushesWithoutDatabase`).
 */
import { config } from '../config.js'
import { createLogger } from '../lib/logger.js'
import { isNoticeKind, kindDefault, severityDefault, type NoticeKind, type PushPriority, type PushSetting } from '../lib/noticeKinds.js'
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
 * Kinds pushed without the database: a crash is raised as the process dies, and a hanging database
 * must not use up the few seconds it has before the publish starts (`lib/processErrors.ts`).
 */
const DIRECT_KINDS: ReadonlySet<string> = new Set<NoticeKind>(['process_crash'])

/** True for a kind pushed without the database; `notify()` starts its push before recording it. */
export function pushesWithoutDatabase(kind: string): boolean {
  return DIRECT_KINDS.has(kind)
}

/** The kind's setting; its default when the database cannot answer, its severity's for a kind outside the catalog. */
async function settingFor({ kind, severity }: NoticeInput): Promise<PushSetting> {
  if (!isNoticeKind(kind)) {
    log.warn({ kind: String(kind) }, 'unknown notice kind: pushing by its severity')
    return severityDefault(severity)
  }
  try {
    return await pushSettingFor(kind)
  } catch (err) {
    log.warn({ err, kind }, 'push settings unavailable: using the default')
    return kindDefault(kind)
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

/** Publish; a failure is logged and, unless `record` is false, kept on today's row for the settings page. */
async function publish(push: NtfyPush, kind: string, now: Date, record = true): Promise<PublishResult> {
  const result = await publishNtfy(push)
  if (!result.ok) {
    log.warn({ reason: result.reason, kind }, 'push failed')
    if (record) await recordPushFailure(result.reason, now)
  }
  return result
}

function noticePush(input: NoticeInput, priority: PushPriority): NtfyPush {
  return { title: input.title, message: input.message, severity: input.severity, priority, link: input.link }
}

/**
 * Push a notice just recorded as `noticeId` (null when recording failed). Without a topic, for a kind
 * switched off, or for a notice pushed within `repushAfterHours` and still unseen, nothing goes out.
 * Past the daily cap only critical notices go out; the first other notice turned away sends one
 * "paused" push instead and gives its claim back. Reader feedback also stops at its own smaller cap.
 * A kind pushed without the database skips all of that: its setting as last read, then the publish.
 */
export async function pushNotice(input: NoticeInput, noticeId: string | null, now = new Date()): Promise<void> {
  try {
    if (!config.notices.push.topic) return
    if (pushesWithoutDatabase(input.kind)) {
      const setting = cachedPushSettingFor(input.kind)
      if (setting.enabled) await publish(noticePush(input, setting.priority), input.kind, now, false)
      return
    }

    const setting = await settingFor(input)
    if (!setting.enabled) return
    const pushClaim = noticeId ? await claim(noticeId) : null
    if (pushClaim === 'refused') return

    const slot = { critical: input.severity === 'critical', feedback: input.kind === 'reader_feedback' }
    if (await takePushSlot(now, slot)) {
      await publish(noticePush(input, setting.priority), input.kind, now)
      return
    }
    if (pushClaim) await release(pushClaim)
    if (await claimPushPause(now)) await publish(PAUSED, input.kind, now)
    else log.debug({ kind: input.kind }, 'push skipped: daily cap reached')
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
