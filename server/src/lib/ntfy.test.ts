import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPost = vi.hoisted(() => vi.fn())
vi.mock('axios', () => ({ default: { post: mockPost } }))

// Every log line the publish writes, the retry's included; serialized as pino would, through the real error serializer
const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('./logger.js', async importOriginal => ({ ...(await importOriginal<typeof import('./logger.js')>()), createLogger: () => mockLog }))

const { publishNtfy } = await import('./ntfy.js')
const { serializeError } = await import('./logger.js')
const { config } = await import('../config.js')

const TOPIC = 'topic-abc123'
const TOKEN = 'tk_test_token'
const push = { title: 'Job failed: Crawl Feeds', message: 'Its error is on the admin page.', priority: 2 as const, link: '/admin/jobs' }

/** An axios-shaped error: an answer with a status, or none and a code; like axios's, it carries the request it failed on. */
function httpError(status: number) {
  return Object.assign(new Error(`Request failed with status code ${status}`), {
    isAxiosError: true,
    response: { status },
    config: { url: config.notices.push.url, headers: { Authorization: `Bearer ${TOKEN}` }, data: JSON.stringify({ topic: TOPIC }) },
  })
}

/** What the log calls would write: each call's fields, an `err` through the logger's serializer. */
const loggedLines = () =>
  Object.values(mockLog)
    .flatMap(fn => fn.mock.calls)
    .map(args => JSON.stringify(args.map(arg => (arg && typeof arg === 'object' && 'err' in arg ? { ...arg, err: serializeError(arg.err) } : arg))))
function networkError(code: string, message = code) {
  return Object.assign(new Error(message), { isAxiosError: true, code })
}

const sentBody = () => mockPost.mock.calls[0]![1] as Record<string, unknown>
const sentOptions = () => mockPost.mock.calls[0]![2] as { headers: Record<string, string>; timeout: number }

describe('publishNtfy', () => {
  const env = { topic: process.env.NTFY_TOPIC, token: process.env.NTFY_TOKEN }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NTFY_TOPIC = TOPIC
    process.env.NTFY_TOKEN = TOKEN
    mockPost.mockResolvedValue({ status: 200, data: {} })
  })

  afterEach(() => {
    for (const [name, value] of [
      ['NTFY_TOPIC', env.topic],
      ['NTFY_TOKEN', env.token],
    ] as const) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })

  it('posts JSON to the server root with the topic in the body, never in the URL', async () => {
    expect(await publishNtfy(push)).toEqual({ ok: true })
    const [url] = mockPost.mock.calls[0]!
    expect(url).toBe(config.notices.push.url)
    expect(url).not.toContain(TOPIC)
    expect(sentBody()).toEqual({
      topic: TOPIC,
      title: push.title,
      message: push.message,
      priority: 2,
      tags: ['information_source'],
      click: `${config.clientUrl}/admin/jobs`,
    })
    expect(sentOptions().timeout).toBe(config.notices.push.timeoutMs)
  })

  it('tags by priority, good news with tada, and links to the Notices page without a link', async () => {
    for (const priority of [1, 2, 3, 4, 5] as const) await publishNtfy({ ...push, priority, link: null })
    await publishNtfy({ ...push, priority: 2, goodNews: true, link: undefined })
    expect(mockPost.mock.calls.map(c => (c[1] as { tags: string[] }).tags)).toEqual([
      ['information_source'],
      ['information_source'],
      ['warning'],
      ['rotating_light'],
      ['rotating_light'],
      ['tada'],
    ])
    expect(new Set(mockPost.mock.calls.map(c => (c[1] as { click: string }).click))).toEqual(new Set([`${config.clientUrl}/admin/notices`]))
  })

  it('sends a sequence id only when given (the weekly digest)', async () => {
    await publishNtfy(push)
    expect(sentBody()).not.toHaveProperty('sequence_id')

    mockPost.mockClear()
    await publishNtfy({ ...push, sequenceId: 'actually-relevant-2026-12-09' })
    expect(sentBody().sequence_id).toBe('actually-relevant-2026-12-09')
  })

  it('cuts a title to 1,024 bytes without splitting a character', async () => {
    await publishNtfy({ ...push, title: '€'.repeat(400) })
    const title = sentBody().title as string
    expect(Buffer.byteLength(title, 'utf8')).toBeLessThanOrEqual(config.notices.push.maxTitleBytes)
    expect(title).toMatch(/^€+…$/)
  })

  it('sends the token as a Bearer header, and no Authorization header without one', async () => {
    await publishNtfy(push)
    expect(sentOptions().headers.Authorization).toBe(`Bearer ${TOKEN}`)

    mockPost.mockClear()
    delete process.env.NTFY_TOKEN
    await publishNtfy(push)
    expect(sentOptions().headers).not.toHaveProperty('Authorization')
  })

  it('publishes nothing without a topic', async () => {
    delete process.env.NTFY_TOPIC
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'not configured' })
    expect(mockPost).not.toHaveBeenCalled()
  })

  it('cuts a message to the byte limit without splitting a multi-byte character', async () => {
    // 3 bytes each: 1,500 characters are 4,500 bytes, under the 2,000-character cut
    await publishNtfy({ ...push, message: '€'.repeat(1500) })
    const message = sentBody().message as string
    const bytes = Buffer.byteLength(message, 'utf8')
    expect(bytes).toBeLessThanOrEqual(config.notices.push.maxMessageBytes)
    expect(bytes).toBeGreaterThan(config.notices.push.maxMessageBytes - 4)
    expect(message).not.toContain('�')
    expect(message.endsWith('…')).toBe(true)
    expect(message.slice(0, -1)).toMatch(/^€+$/)

    mockPost.mockClear()
    // A four-byte character at the byte limit is left out whole: 1,363 × 3 + 4 + 3 (the ellipsis) = 4,096
    await publishNtfy({ ...push, message: '€'.repeat(1363) + '😀'.repeat(10) })
    expect(sentBody().message).toBe(`${'€'.repeat(1363)}😀…`)
  })

  it('cuts a long message at the character limit without splitting a surrogate pair', async () => {
    await publishNtfy({ ...push, message: '😀'.repeat(1100) })
    const message = sentBody().message as string
    expect(message.length).toBeLessThanOrEqual(2000)
    expect(message).toMatch(/^(😀)+…$/u)
  })

  it('leaves a message within the limit as it is', async () => {
    await publishNtfy({ ...push, message: 'ü'.repeat(100) })
    expect(sentBody().message).toBe('ü'.repeat(100))
  })

  it('names a failure by status, timeout or network code, never by its text', async () => {
    mockPost.mockRejectedValue(httpError(403))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'HTTP 403' })

    mockPost.mockRejectedValue(networkError('ECONNABORTED', 'timeout of 5000ms exceeded'))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'timed out' })

    mockPost.mockRejectedValue(networkError('ENOTFOUND', `getaddrinfo ENOTFOUND ${TOPIC}`))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'ENOTFOUND' })

    mockPost.mockRejectedValue(new Error(`something about ${TOPIC}`))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'request failed' })
  })

  it('retries a 5xx, a timeout or a dropped connection once, and a 429 or any other 4xx not at all', async () => {
    mockPost.mockRejectedValueOnce(httpError(503)).mockResolvedValueOnce({ status: 200 })
    expect(await publishNtfy(push)).toEqual({ ok: true })
    expect(mockPost).toHaveBeenCalledTimes(2)

    mockPost.mockReset()
    mockPost.mockRejectedValue(httpError(503))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'HTTP 503' })
    expect(mockPost).toHaveBeenCalledTimes(2)

    for (const err of [networkError('ECONNABORTED', 'timeout of 5000ms exceeded'), networkError('ECONNRESET', 'socket hang up')]) {
      mockPost.mockReset()
      mockPost.mockRejectedValueOnce(err).mockResolvedValueOnce({ status: 200 })
      expect(await publishNtfy(push)).toEqual({ ok: true })
      expect(mockPost).toHaveBeenCalledTimes(2)
    }

    for (const status of [429, 401, 400]) {
      mockPost.mockReset()
      mockPost.mockRejectedValue(httpError(status))
      expect(await publishNtfy(push)).toEqual({ ok: false, reason: `HTTP ${status}` })
      expect(mockPost).toHaveBeenCalledTimes(1)
    }
  })

  it('never writes the topic or the token to a log line, a retried failure included', async () => {
    mockPost.mockRejectedValue(httpError(503))
    expect(await publishNtfy(push)).toEqual({ ok: false, reason: 'HTTP 503' })
    // The retry logged its error; written as pino would write it, it holds neither
    expect(loggedLines().length).toBeGreaterThan(0)
    for (const line of loggedLines()) {
      expect(line).not.toContain(TOPIC)
      expect(line).not.toContain(TOKEN)
    }
  })
})
