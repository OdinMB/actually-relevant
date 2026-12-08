import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { fetchWithResponseTimeout, ResponseTimeoutError } from './responseTimeout'
import { answeringFetch, signalOf, stalledFetch } from '../test/fetch'

const LIMIT_MS = 1000

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('fetchWithResponseTimeout', () => {
  it('gives up with a ResponseTimeoutError when the response has not started within the limit, and not before', async () => {
    const fetchMock = stalledFetch()
    vi.stubGlobal('fetch', fetchMock)
    const outcome = fetchWithResponseTimeout('/api/stories/slow', undefined, LIMIT_MS).catch((e: unknown) => e)

    await vi.advanceTimersByTimeAsync(LIMIT_MS - 1)
    expect(signalOf(fetchMock).aborted).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    const error = await outcome
    expect(error).toBeInstanceOf(ResponseTimeoutError)
    expect(error).toMatchObject({ name: 'ResponseTimeoutError', limitMs: LIMIT_MS })
    expect(signalOf(fetchMock).aborted).toBe(true)
  })

  it('leaves a response that started in time alone, however long its body then takes', async () => {
    const response = new Response('{}')
    const fetchMock = answeringFetch(response)
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchWithResponseTimeout('/api/stories/fast', { headers: { Accept: 'application/json' } }, LIMIT_MS)).resolves.toBe(response)
    await vi.advanceTimersByTimeAsync(LIMIT_MS * 10)

    expect(signalOf(fetchMock).aborted).toBe(false)
    expect(fetchMock).toHaveBeenCalledWith('/api/stories/fast', expect.objectContaining({ headers: { Accept: 'application/json' } }))
  })

  it("still aborts on the caller's signal, rejecting with the caller's reason rather than a timeout", async () => {
    vi.stubGlobal('fetch', stalledFetch())
    const caller = new AbortController()
    const outcome = fetchWithResponseTimeout('/api/stories/slow', { signal: caller.signal }, LIMIT_MS).catch((e: unknown) => e)
    const reason = new DOMException('The page was left', 'AbortError')

    caller.abort(reason)

    expect(await outcome).toBe(reason)
  })

  it('rejects at once when the caller aborted before the request', async () => {
    const fetchMock = stalledFetch()
    vi.stubGlobal('fetch', fetchMock)
    const caller = new AbortController()
    const reason = new DOMException('Already gone', 'AbortError')
    caller.abort(reason)

    await expect(fetchWithResponseTimeout('/api/stories/slow', { signal: caller.signal }, LIMIT_MS)).rejects.toBe(reason)
    expect(signalOf(fetchMock).aborted).toBe(true)
  })

  it("lets the caller's signal abort the body download after the response started", async () => {
    const fetchMock = answeringFetch(new Response('{}'))
    vi.stubGlobal('fetch', fetchMock)
    const caller = new AbortController()
    await fetchWithResponseTimeout('/api/stories/fast', { signal: caller.signal }, LIMIT_MS)

    caller.abort()

    expect(signalOf(fetchMock).aborted).toBe(true)
  })
})
