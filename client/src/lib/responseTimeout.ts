/** A request whose response had not started (no headers) within its limit, so it was aborted (`fetchWithResponseTimeout`). */
export class ResponseTimeoutError extends Error {
  constructor(public readonly limitMs: number) {
    super(`No response within ${limitMs} ms`)
    this.name = 'ResponseTimeoutError'
  }
}

/**
 * `fetch`, aborted if its response has not started within `limitMs`: it then rejects with a
 * `ResponseTimeoutError`. The limit ends when the headers arrive, so the body may take as long as
 * it takes. A signal in `init` still aborts the request, the body download included, and the
 * request then rejects with that signal's reason, as `fetch` does.
 *
 * Built from a plain timer and controller rather than `AbortSignal.timeout`/`AbortSignal.any`,
 * which older mobile browsers lack.
 */
export async function fetchWithResponseTimeout(input: string, init: RequestInit | undefined, limitMs: number): Promise<Response> {
  const controller = new AbortController()
  const callerSignal = init?.signal
  if (callerSignal) {
    const forward = () => controller.abort(callerSignal.reason)
    if (callerSignal.aborted) forward()
    // Kept after the headers arrive, so the caller can still abort the body download
    else callerSignal.addEventListener('abort', forward, { once: true })
  }

  let timedOut = false
  const timer = setTimeout(() => {
    timedOut = true
    controller.abort()
  }, limitMs)
  try {
    return await fetch(input, { ...init, signal: controller.signal })
  } catch (err) {
    throw timedOut ? new ResponseTimeoutError(limitMs) : err
  } finally {
    clearTimeout(timer)
  }
}
