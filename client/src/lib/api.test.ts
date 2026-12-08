import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { ApiError, isNotFound, isRateLimited, publicApi, READ_RESPONSE_TIMEOUT_MS } from './api'
import { ResponseTimeoutError } from './responseTimeout'
import { answeringFetch, signalOf, stalledFetch } from '../test/fetch'

describe('isNotFound', () => {
  it('is true only for a 404 answer from the API', () => {
    expect(isNotFound(new ApiError(404, 'Story not found'))).toBe(true)
    expect(isNotFound(new ApiError(500, 'Failed to fetch story'))).toBe(false)
    expect(isNotFound(new ApiError(503, 'Service Unavailable'))).toBe(false)
    expect(isNotFound(new TypeError('Failed to fetch'))).toBe(false)
    expect(isNotFound(null)).toBe(false)
  })
})

describe('isRateLimited', () => {
  it('is true only for a 429 answer from the API', () => {
    expect(isRateLimited(new ApiError(429, 'Too many search requests. Please try again later.'))).toBe(true)
    expect(isRateLimited(new ApiError(503, 'Service Unavailable'))).toBe(false)
    expect(isRateLimited(new TypeError('Failed to fetch'))).toBe(false)
    expect(isRateLimited(null)).toBe(false)
  })
})

describe('publicApi requests', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('throws an ApiError with the status and the error text of a failed answer', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ error: 'Story not found' }), { status: 404 })))
    const error = await publicApi.stories.get('gone').catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiError)
    expect(error).toMatchObject({ status: 404, message: 'Story not found' })
    expect(isNotFound(error)).toBe(true)
  })
})

describe('publicApi on a stalled connection', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  /** Notes when `promise` settles, without letting it reject unhandled. */
  function track<T>(promise: Promise<T>) {
    const state: { settled: boolean; error?: unknown } = { settled: false }
    promise.then(
      () => (state.settled = true),
      (error: unknown) => Object.assign(state, { settled: true, error }),
    )
    return state
  }

  it('gives up on a read whose response has not started within the limit, as a failure that is not a 404', async () => {
    const fetchMock = stalledFetch()
    vi.stubGlobal('fetch', fetchMock)
    const read = track(publicApi.stories.get('slow'))

    await vi.advanceTimersByTimeAsync(READ_RESPONSE_TIMEOUT_MS - 1)
    expect(read.settled).toBe(false)

    await vi.advanceTimersByTimeAsync(1)
    expect(read.error).toBeInstanceOf(ResponseTimeoutError)
    expect(isNotFound(read.error)).toBe(false)
    expect(signalOf(fetchMock).aborted).toBe(true)
  })

  it('reads a response that started in time, whenever its body arrives', async () => {
    let finishBody: () => void = () => {}
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        finishBody = () => {
          controller.enqueue(new TextEncoder().encode('{"title":"Fast"}'))
          controller.close()
        }
      },
    })
    const fetchMock = answeringFetch(new Response(body, { headers: { 'Content-Type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
    const read = publicApi.stories.get('fast')

    await vi.advanceTimersByTimeAsync(READ_RESPONSE_TIMEOUT_MS * 3)
    finishBody()

    await expect(read).resolves.toEqual({ title: 'Fast' })
    expect(signalOf(fetchMock).aborted).toBe(false)
  })

  it.each([
    ['a signup', () => publicApi.subscribe({ email: 'reader@example.com', formToken: 'form-token' })],
    ['a feedback report', () => publicApi.submitFeedback({ category: 'general', message: 'Hello', formToken: 'form-token' })],
    ['a confirmation', () => publicApi.confirmSubscription({ token: 'token', email: 'reader@example.com' })],
  ])('waits on %s for as long as the server takes, and sends it once', async (_, send) => {
    const fetchMock = stalledFetch()
    vi.stubGlobal('fetch', fetchMock)
    const write = track(send())

    await vi.advanceTimersByTimeAsync(10 * 60 * 1000)

    expect(write.settled).toBe(false)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
