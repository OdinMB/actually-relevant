import { it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const { default: prisma } = await import('../lib/prisma.js')
const { describeDb, useTestDatabase } = await import('../test/db/harness.js')
const { recordNotice } = await import('./adminNotices.js')
const { pushNotice } = await import('./noticePush.js')
const { publishPushBundle } = await import('./noticePushBundle.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

const NOW = new Date('2026-12-06T10:00:00Z')
const LATER = new Date('2026-12-06T10:50:00Z')

const SUBMITTED = 'Your story about my neighbour Jane Doe is wrong'
const EMAIL = 'jane.doe@example.com'
const IP = '203.0.113.42'
const LOG_LINE = 'PrismaClientKnownRequestError: Unique constraint failed on the fields: (`email`)'
const leaky = `${SUBMITTED} (${EMAIL}, ${IP}) ${LOG_LINE}`

const bounce: NoticeInput = { source: 'plunk', severity: 'warning', kind: 'plunk_bounce', title: leaky, message: leaky }
const sent: NoticeInput = { source: 'newsletter', severity: 'info', kind: 'newsletter_sent', title: leaky, message: leaky, pushFill: { name: 'uplifting' } }

/** Record and push a notice, as `notify()` does. */
const raise = async (input: NoticeInput) => pushNotice(input, (await recordNotice(input))?.id ?? null, { now: NOW })

describeDb('the push bundle (PostgreSQL)', () => {
  useTestDatabase()
  const topic = process.env.NTFY_TOPIC

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NTFY_TOPIC = 'topic-abc'
    mockPublish.mockResolvedValue({ ok: true })
  })

  afterEach(() => {
    if (topic === undefined) delete process.env.NTFY_TOPIC
    else process.env.NTFY_TOPIC = topic
  })

  it('gathers bundled kinds without publishing them, then publishes one bundle with catalog words only', async () => {
    await raise(bounce)
    await raise(bounce)
    await raise(sent)
    expect(mockPublish).not.toHaveBeenCalled()

    expect(await publishPushBundle(LATER)).toEqual(['2026-12-06'])
    expect(mockPublish).toHaveBeenCalledOnce()
    const push = mockPublish.mock.calls[0]![0] as { title: string; message: string; sequenceId: string; priority: number }
    expect(push).toMatchObject({ sequenceId: 'actually-relevant-2026-12-06', priority: 2 })
    expect(push.message).toBe('Issue sent: 1 (Actually Uplifting 1)\nPermanent bounce: 2')
    for (const junk of [SUBMITTED, EMAIL, IP, LOG_LINE, 'Jane', 'Prisma']) expect(JSON.stringify(push)).not.toContain(junk)
  })

  it('republishes only when something joined since its last publish, each republish taking a slot', async () => {
    await raise(bounce)
    await publishPushBundle(LATER)
    await publishPushBundle(LATER)
    expect(mockPublish).toHaveBeenCalledOnce()

    await raise(bounce)
    await publishPushBundle(LATER)
    expect(mockPublish).toHaveBeenCalledTimes(2)
    expect((mockPublish.mock.calls[1]![0] as { message: string }).message).toBe('Permanent bounce: 2')

    const [day] = await prisma.noticePushDay.findMany()
    expect(day).toMatchObject({ sent: 2, kindSent: { bundle: 2 } })
  })
})
