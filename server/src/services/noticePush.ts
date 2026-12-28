/**
 * Whether and how an owner alert goes out as a push (`.context/admin-notices.md`, "Push"), the third
 * step of `notify()`: the decision (the kind's setting, good news, the weekly digest in
 * `noticePushWeeks.ts`, the claim on the notice, the noise rule, a slot under the daily cap in
 * `noticePushDays.ts`), then the ntfy publish.
 * Also the settings page's status and the test push.
 *
 * A push says only its kind's catalog template (`lib/noticeKinds.ts`, `pushTextOf`): the notice's own
 * title and message are stored and forwarded, never pushed.
 *
 * Never throws and never waits long (`lib/ntfy.ts` bounds the publish), so `notify()` keeps its
 * contract. A database error falls back on the setting last read, an unclaimed push and an in-process
 * count, so an alert raised while the database is down still reaches the owner, unless its kind goes
 * in the weekly digest. A crash's decision has a deadline (`pushDeadline`), so a hanging database cannot hold its
 * push past it either.
 */
import { config } from '../config.js'
import { beforeDeadline, DeadlineExceededError } from '../lib/deadline.js'
import { createLogger } from '../lib/logger.js'
import {
  goodNewsText,
  isGoodNewsKind,
  isNoticeKind,
  pushTextOf,
  QUIET_PRIORITY,
  type NoticeKind,
  type PushFill,
  type PushSetting,
  type PushText,
} from '../lib/noticeKinds.js'
import { publishNtfy, type NtfyPush, type PublishResult } from '../lib/ntfy.js'
import { BadRequestError } from '../utils/errors.js'
import { claimNoticePush, releaseNoticePush, type NoticeInput, type PushClaim } from './adminNotices.js'
import { claimGoodNews } from './noticeGoodNews.js'
import { cachedPushSettingFor, pushSettingFor } from './noticePushSettings.js'
import { claimPushPause, readPushDay, recordPushFailure, takePushSlot } from './noticePushDays.js'
import { addToDigest } from './noticePushWeeks.js'

const log = createLogger('notice-push')

/** A push at this priority or above makes a sound, so the cap never turns it away (it still counts). */
const EXEMPT_PRIORITY = 3

const PAUSED: NtfyPush = {
  title: 'Push paused until tomorrow (UTC)',
  message: `${config.notices.push.dailyCap} pushes went out today, the daily limit. Notices are still recorded on the Notices page, and those at priority 3 and above still push; the rest resume at midnight UTC.`,
  priority: QUIET_PRIORITY,
  link: '/admin/notices',
}

const TEST: NtfyPush = {
  title: 'Test notification',
  message: `Push notifications from ${config.site.name} reach this device.`,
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

/** The kind's setting, the one last read when the database cannot answer; null for a kind outside the catalog, which pushes nothing. */
async function settingFor(kind: NoticeKind): Promise<PushSetting | null> {
  if (!isNoticeKind(kind)) {
    log.warn({ kind: String(kind) }, 'unknown notice kind: it has no push template, so nothing is pushed')
    return null
  }
  try {
    return await pushSettingFor(kind)
  } catch (err) {
    log.warn({ err, kind }, 'push settings unavailable: using the setting last read')
    return cachedPushSettingFor(kind)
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

/** Publish; a failure is logged and kept on today's row for the settings page, and never retried later. */
export async function publishPush(push: NtfyPush, kind: string, now: Date): Promise<PublishResult> {
  const result = await publishNtfy(push)
  if (!result.ok) {
    log.warn({ reason: result.reason, kind }, 'push failed')
    await recordPushFailure(result.reason, now)
  }
  return result
}

/** In place of a push the cap turned away: the day's one pause message once the cap is full, else nothing. */
export async function pauseInstead(now: Date, kind: string): Promise<NtfyPush | null> {
  if (await claimPushPause(now)) return PAUSED
  log.debug({ kind }, 'push skipped: daily cap reached')
  return null
}

/** The fill's name, the weekly digest's split key (`''` without one). */
function digestName(fill: PushFill | undefined): string {
  const name = fill?.name
  return typeof name === 'string' ? name : ''
}

/** A good-news event raised by one of our own accounts: neither pinged nor counted. */
const isStaffEvent = (fill: PushFill | undefined) => fill?.who === 'staff'

/** The ping of a good-news event that reached an early ping or a milestone, or null; claimed even while the kind is off, so no stale one fires later. */
async function goodNewsPing(kind: NoticeKind): Promise<PushText | null> {
  if (!isGoodNewsKind(kind)) return null
  try {
    const reached = await claimGoodNews(kind)
    return reached === null ? null : goodNewsText(kind, reached)
  } catch (err) {
    log.warn({ err, kind }, 'could not count the good news: going on without a ping')
    return null
  }
}

const noticePush = (input: NoticeInput, setting: PushSetting): NtfyPush => ({
  ...pushTextOf(input.kind, input.pushFill),
  priority: setting.priority,
  link: input.link,
})

/**
 * The push decision. The push to publish (the notice's template, a good-news ping, or the day's one
 * pause message), or null for none. An early ping or a milestone pushes at once at `QUIET_PRIORITY`
 * under its kind's caps, or joins the weekly digest when they turn it away; a bundled kind joins the
 * week's digest and pushes nothing itself; anything else is claimed (the noise rule) and takes a slot. Past
 * the daily cap only pushes at 3 and above get one; the first other push turned away gives its claim
 * back and returns the pause message. A kind with its own smaller cap (`kindDailyCaps`) also stops there.
 */
async function decide(input: NoticeInput, noticeId: string | null, now: Date): Promise<NtfyPush | null> {
  const { kind } = input
  const fill: PushFill | undefined = input.pushFill
  const setting = await settingFor(kind)
  if (!setting || isStaffEvent(fill)) return null
  const ping = await goodNewsPing(kind)
  if (!setting.enabled) return null

  if (ping) {
    if (await takePushSlot(now, { exempt: false, kind })) return { ...ping, priority: QUIET_PRIORITY, goodNews: true, link: input.link }
    await addToDigest(now, kind, digestName(fill), setting.priority)
    return pauseInstead(now, kind)
  }
  if (setting.delivery === 'bundled') {
    await addToDigest(now, kind, digestName(fill), setting.priority)
    return null
  }

  const pushClaim = noticeId ? await claim(noticeId) : null
  if (pushClaim === 'refused') return null
  if (await takePushSlot(now, { exempt: setting.priority >= EXEMPT_PRIORITY, kind })) return noticePush(input, setting)
  if (pushClaim) await release(pushClaim)
  return pauseInstead(now, kind)
}

/**
 * The push when the decision missed its deadline: the notice by the setting last read, without waiting
 * for the claim or the cap. A bundled kind pushes nothing (the digest needs the database), and so does
 * a good-news kind, whose thresholds cannot be claimed, unless the owner set it to push now.
 */
function pushWithoutDatabase(input: NoticeInput): NtfyPush | null {
  if (!isNoticeKind(input.kind) || isStaffEvent(input.pushFill)) return null
  const setting = cachedPushSettingFor(input.kind)
  if (!setting.enabled || setting.delivery === 'bundled') return null
  log.warn({ kind: input.kind }, 'the database did not answer in time: pushing by the setting last read')
  return noticePush(input, setting)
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
    if (push) await publishPush(push, input.kind, now)
  } catch (err) {
    log.warn({ err, kind: input.kind }, 'push failed unexpectedly')
  }
}

/** The settings page's test push: past settings, claim and cap; its failure is recorded like any other. */
export async function sendTestPush(now = new Date()): Promise<PublishResult> {
  if (!config.notices.push.topic) throw new BadRequestError('Push is not configured: set NTFY_TOPIC and NTFY_TOKEN on the API service.')
  return publishPush(TEST, 'test', now)
}

export interface PushStatus {
  /** A topic is set; the topic and token themselves are never returned. */
  configured: boolean
  /** Today's pushes against the cap; pushes at 3 and above can take `sent` past `limit`. */
  cap: { sent: number; limit: number }
  lastFailure: { at: Date; reason: string } | null
}

/** Whether push is set up, today's count against the cap, and the newest failure within a week. */
export async function pushStatus(now = new Date()): Promise<PushStatus> {
  const { topic, dailyCap } = config.notices.push
  const { sent, lastFailure } = await readPushDay(now)
  return { configured: Boolean(topic), cap: { sent, limit: dailyCap }, lastFailure }
}
