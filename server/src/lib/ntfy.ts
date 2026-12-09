/**
 * One push to ntfy (`.context/admin-notices.md`, "Push"): builds the message and posts it as JSON
 * to the server's root, with the topic in the body, never in the URL, since the axios error
 * serializer (`lib/logger.ts`) logs a failed request's URL. A failure comes back as a short reason
 * (`HTTP 401`, `timed out`, a network code), never as error text or a header.
 */
import axios from 'axios'
import { config } from '../config.js'
import { truncateNoticeMessage } from '../services/adminNotices.js'
import type { PushPriority } from './noticeKinds.js'
import { isRetryableError, responseStatus, withRetry } from './retry.js'

export interface NtfyPush {
  title: string
  message: string
  priority: PushPriority
  /** A relative admin path; the Notices page without one. */
  link?: string | null
  /** An early ping or a milestone: tagged as good news. */
  goodNews?: boolean
  /** Replaces the earlier notification with the same id in the apps (the weekly digest). */
  sequenceId?: string
}

export type PublishResult = { ok: true } | { ok: false; reason: string }

/** ntfy's one emoji tag: by how loud the push is, or good news. */
function tagOf({ priority, goodNews }: NtfyPush): string {
  if (goodNews) return 'tada'
  if (priority >= 4) return 'rotating_light'
  return priority === 3 ? 'warning' : 'information_source'
}

const ELLIPSIS = '…'

/** `text` cut to at most `maxBytes` of UTF-8, ending in an ellipsis when cut; never splits a character. */
export function cutToBytes(text: string, maxBytes: number): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  const budget = maxBytes - Buffer.byteLength(ELLIPSIS, 'utf8')
  let used = 0
  let out = ''
  // for…of walks code points, so a surrogate pair is one step
  for (const char of text) {
    used += Buffer.byteLength(char, 'utf8')
    if (used > budget) break
    out += char
  }
  return out + ELLIPSIS
}

/** Why a publish failed, in words safe to log and store: the status, a timeout, or the network code. */
function failureReason(err: unknown): string {
  const status = responseStatus(err)
  if (status !== undefined) return `HTTP ${status}`
  const code = (err as { code?: unknown } | null)?.code
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return 'timed out'
  if (typeof code === 'string' && /^[A-Z_]+$/.test(code)) return code
  return 'request failed'
}

/**
 * Worth a second attempt: a timeout, a dropped connection or a 5xx. Never a 429 or another 4xx: the
 * rate bucket refills one request every 5 s, so an immediate retry only spends more of the budget.
 */
function retryable(err: unknown): boolean {
  const status = responseStatus(err)
  return status === undefined ? isRetryableError(err) : status >= 500
}

/**
 * Publish one push. One attempt and one retry on a timeout, a dropped connection or a 5xx, each
 * bounded by the timeout, so a caller waits seconds at most. A retried timeout can deliver twice; a
 * duplicate push is harmless. Never throws.
 */
export async function publishNtfy(push: NtfyPush): Promise<PublishResult> {
  const { url, topic, token, timeoutMs, maxTitleBytes, maxMessageBytes } = config.notices.push
  if (!topic) return { ok: false, reason: 'not configured' }

  const body = {
    topic,
    title: cutToBytes(push.title, maxTitleBytes),
    message: cutToBytes(truncateNoticeMessage(push.message), maxMessageBytes),
    priority: push.priority,
    tags: [tagOf(push)],
    click: `${config.clientUrl}${push.link || '/admin/notices'}`,
    ...(push.sequenceId ? { sequence_id: push.sequenceId } : {}),
  }
  const headers: Record<string, string> = token ? { Authorization: `Bearer ${token}` } : {}
  try {
    await withRetry(() => axios.post(url, body, { headers, timeout: timeoutMs, maxContentLength: 64 * 1024 }), {
      retries: 1,
      baseDelayMs: 500,
      retryOn: retryable,
    })
    return { ok: true }
  } catch (err) {
    return { ok: false, reason: failureReason(err) }
  }
}
