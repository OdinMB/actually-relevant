/**
 * Why an OpenAI request's attempt ended without a usable answer, read from what came back
 * (`failureOfAnswer`) or from the error it threw (`failureOfError`): its HTTP status (null where no
 * answer came: a lost connection, a timeout, an abort), the error's type or code, and a short message
 * with anything key-like taken out (`sanitizedMessage`).
 *
 * Also the watch an eval call keeps over its own attempts (`watchAttempts`): the spend guard
 * (`lib/openaiSpend.ts`) notes each attempt that failed, or that it had to settle at its reservation,
 * with what it settled at, so a failure the SDK's retry hid (a retry the task cap refused) still
 * reaches the call's record. The guard runs only under an eval command, so production never notes one.
 */
import { AsyncLocalStorage } from 'node:async_hooks'

export interface RequestFailure {
  /** The HTTP status; null when no answer came. */
  status: number | null
  /** OpenAI's error type and code (`server_error/invalid_content`), the code under a lost connection, or the error's name. */
  type: string
  message: string
}

/** One attempt that failed or settled at its reservation, with what the task cap settled it at. */
export interface FailedAttempt extends RequestFailure {
  settledUsd: number
}

const MAX_MESSAGE = 200

/** One line of at most `max` characters: keys, bearer tokens, markup and control characters taken out. */
export function sanitizedMessage(text: string, max: number = MAX_MESSAGE): string {
  const clean = text
    .replace(/sk-[A-Za-z0-9_*-]{3,}/g, 'sk-…')
    .replace(/Bearer\s+\S+/gi, 'Bearer …')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v : null)

/** OpenAI's `type/code`, either alone, or null when neither is given. */
function typeAndCode(error: Record<string, unknown> | null): string | null {
  const parts = [text(error?.type), text(error?.code)].filter((p): p is string => p !== null)
  return parts.length > 0 ? parts.join('/') : null
}

/** A failed answer: OpenAI's error body when it is one (`{"error": {"message", "type", "code"}}`), else the start of the body. */
export function failureOfAnswer(status: number, body: string): RequestFailure {
  let error: Record<string, unknown> | null = null
  try {
    const json: unknown = JSON.parse(body)
    if (isRecord(json) && isRecord(json.error)) error = json.error
  } catch {
    // Not JSON: a proxy's page or plain text
  }
  const message = sanitizedMessage(text(error?.message) ?? body)
  return { status, type: typeAndCode(error) ?? 'http', message: message || `HTTP ${status} with no body` }
}

/** A thrown error: an SDK error's status and body, a lost connection's code under it, or the error's name. */
export function failureOfError(err: unknown): RequestFailure {
  if (!(err instanceof Error)) return { status: null, type: 'thrown', message: sanitizedMessage(String(err)) }
  const e = err as Error & { status?: unknown; error?: unknown; cause?: unknown }
  const cause = e.cause instanceof Error ? (e.cause as Error & { code?: unknown }) : null
  const body = isRecord(e.error) ? e.error : null
  const own = { type: (e as { type?: unknown }).type, code: (e as { code?: unknown }).code }
  const type = typeAndCode(body) ?? typeAndCode(own) ?? text(cause?.code) ?? e.name
  const messages = [e.message, cause?.message].filter((m): m is string => text(m) !== null)
  return {
    status: typeof e.status === 'number' ? e.status : null,
    type,
    message: sanitizedMessage([...new Set(messages)].join(': ')),
  }
}

const watch = new AsyncLocalStorage<FailedAttempt[]>()

/** Run `fn`, gathering into `into` every attempt the spend guard notes as failed for the requests `fn` sends. */
export function watchAttempts<T>(into: FailedAttempt[], fn: () => Promise<T>): Promise<T> {
  return watch.run(into, fn)
}

/** Whether a call watches its attempts here: the guard reads a failed answer's body only then. */
export const watchingAttempts = (): boolean => watch.getStore() !== undefined

/** Note a failed attempt for the call that watches it; nothing when none does. */
export function noteFailedAttempt(attempt: FailedAttempt): void {
  watch.getStore()?.push(attempt)
}
