import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockLog = vi.hoisted(() => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }))
vi.mock('./logger.js', () => ({ createLogger: () => mockLog }))

const { config } = await import('../config.js')
const { sendUsageEvent, SERVER_USER_AGENT, serverUserAgent, _resetUsageState } = await import('./pirsch.js')

const event = { name: 'API request', path: '/api', details: { route: '/api/stories', caller: 'news.example.org', status: 200 } }
const HOUR_MS = 60 * 60 * 1000

const fetchMock = vi.fn<typeof fetch>()

beforeEach(() => {
  vi.clearAllMocks()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-01-02T10:00:00Z'))
  vi.stubEnv('PIRSCH_ACCESS_KEY', 'test-key')
  _resetUsageState()
  fetchMock.mockReset()
  fetchMock.mockImplementation(async () => new Response('', { status: 200 }))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('sendUsageEvent', () => {
  it("posts the event to Pirsch with the site's key, under an address of our own", async () => {
    await sendUsageEvent(event)

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] ?? []
    expect(url).toBe('https://api.pirsch.io/api/v1/event')
    expect(init?.method).toBe('POST')
    expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json', Authorization: 'Bearer test-key' })
    expect(init?.signal).toBeInstanceOf(AbortSignal)
    expect(JSON.parse(String(init?.body))).toEqual({
      event_name: 'API request',
      event_meta: { route: '/api/stories', caller: 'news.example.org', status: '200' },
      url: `${config.siteUrl}/api`,
      // Nobody's address and our own name: nothing of the caller
      ip: '192.0.2.1',
      user_agent: SERVER_USER_AGENT,
      disable_bot_filter: true,
      non_interactive: true,
    })
  })

  it('sends nothing without an access key', async () => {
    vi.stubEnv('PIRSCH_ACCESS_KEY', '')
    await sendUsageEvent(event)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('names the site in one word with its address', () => {
    expect(serverUserAgent({ name: 'Actually Relevant', siteUrl: 'https://actuallyrelevant.news' })).toBe(
      'ActuallyRelevantServer/1.0 (+https://actuallyrelevant.news/)',
    )
  })

  it('never throws: a network error or timeout, and a refused event, end quietly', async () => {
    fetchMock.mockRejectedValueOnce(new DOMException('The operation was aborted due to timeout', 'TimeoutError'))
    await expect(sendUsageEvent(event)).resolves.toBeUndefined()
    fetchMock.mockResolvedValueOnce(new Response('bad request', { status: 400 }))
    await expect(sendUsageEvent(event)).resolves.toBeUndefined()
  })

  it('does not retry a failed send', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'))
    await sendUsageEvent(event)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('warns about the first failed send in an hour, logs the rest only at debug, and never logs the key', async () => {
    fetchMock.mockRejectedValue(new Error('ECONNRESET'))
    await sendUsageEvent(event)
    fetchMock.mockResolvedValue(new Response('', { status: 503 }))
    await sendUsageEvent(event)
    await sendUsageEvent(event)
    expect(mockLog.warn).toHaveBeenCalledTimes(1)
    expect(mockLog.debug).toHaveBeenCalledTimes(2)

    vi.setSystemTime(Date.now() + HOUR_MS)
    await sendUsageEvent(event)
    expect(mockLog.warn).toHaveBeenCalledTimes(2)
    expect(JSON.stringify([mockLog.warn.mock.calls, mockLog.debug.mock.calls])).not.toContain('test-key')
  })

  it('sends at most the daily cap of each event, notes it once, and sends again the next day', async () => {
    const cap = config.pirsch.maxEventsPerDay
    for (let i = 0; i < cap + 5; i++) await sendUsageEvent(event)
    expect(fetchMock).toHaveBeenCalledTimes(cap)
    expect(mockLog.info).toHaveBeenCalledTimes(1)

    // A busy API leaves the widget's count alone
    await sendUsageEvent({ ...event, name: 'Widget view' })
    expect(fetchMock).toHaveBeenCalledTimes(cap + 1)

    vi.setSystemTime(new Date('2027-01-03T00:00:01Z'))
    await sendUsageEvent(event)
    expect(fetchMock).toHaveBeenCalledTimes(cap + 2)
  })
})
