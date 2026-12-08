import { vi } from 'vitest'

/** A stand-in for `fetch`, to pass to `vi.stubGlobal('fetch', ...)`. */
export type FetchMock = ReturnType<typeof vi.fn<typeof fetch>>

/**
 * A `fetch` whose response never starts, as on a stalled connection, except for the URLs in
 * `answers`, which get their response at once. Like a browser's, a stalled request rejects with
 * the signal's reason when its signal aborts, at once if it already has.
 */
export function stalledFetch(answers: Record<string, () => Response> = {}): FetchMock {
  return vi.fn<typeof fetch>((input, init) => {
    const answer = typeof input === 'string' ? answers[input] : undefined
    if (answer) return Promise.resolve(answer())
    return new Promise<Response>((_resolve, reject) => {
      const signal = init?.signal
      if (signal?.aborted) reject(signal.reason)
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    })
  })
}

/** A `fetch` that answers at once with `response`. */
export function answeringFetch(response: Response): FetchMock {
  return vi.fn<typeof fetch>().mockResolvedValue(response)
}

/** The signal the `call`th request was sent with. */
export function signalOf(fetchMock: FetchMock, call = 0): AbortSignal {
  const signal = fetchMock.mock.calls[call]?.[1]?.signal
  if (!signal) throw new Error(`request ${call} was sent without a signal`)
  return signal
}
