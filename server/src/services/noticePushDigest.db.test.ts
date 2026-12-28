import { it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

const { default: prisma } = await import('../lib/prisma.js')
const { describeDb, useTestDatabase } = await import('../test/db/harness.js')
const { recordNotice } = await import('./adminNotices.js')
const { pushNotice } = await import('./noticePush.js')
const { publishPushDigest } = await import('./noticePushDigest.js')
const { siteProfile } = await import('../lib/siteProfile.js')
type NoticeInput = import('./adminNotices.js').NoticeInput

// Week of Monday 2026-11-30 to Sunday 2026-12-06 (UTC); the job runs Monday morning
const WEDNESDAY = new Date('2026-12-02T10:00:00Z')
const SUNDAY = new Date('2026-12-06T20:00:00Z')
const MONDAY_RUN = new Date('2026-12-07T07:00:00Z')
const NEXT_MONDAY_RUN = new Date('2026-12-14T07:00:00Z')

const SUBMITTED = 'Your story about my neighbour Jane Doe is wrong'
const EMAIL = 'jane.doe@example.com'
const IP = '203.0.113.42'
const LOG_LINE = 'PrismaClientKnownRequestError: Unique constraint failed on the fields: (`email`)'
const leaky = `${SUBMITTED} (${EMAIL}, ${IP}) ${LOG_LINE}`

const bounce: NoticeInput = { source: 'plunk', severity: 'warning', kind: 'plunk_bounce', title: leaky, message: leaky }
const sent: NoticeInput = { source: 'newsletter', severity: 'info', kind: 'newsletter_sent', title: leaky, message: leaky, pushFill: { name: 'uplifting' } }

/** Record and push a notice, as `notify()` does. */
const raise = async (input: NoticeInput, now = WEDNESDAY) => pushNotice(input, (await recordNotice(input))?.id ?? null, { now })

describeDb('the weekly push digest (PostgreSQL)', () => {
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

  it('gathers bundled kinds over the week without publishing them, then publishes one digest with catalog words only', async () => {
    await raise(bounce)
    await raise(bounce, SUNDAY)
    await raise(sent)
    expect(mockPublish).not.toHaveBeenCalled()

    // Not before the week has ended
    expect(await publishPushDigest(SUNDAY)).toEqual([])
    expect(mockPublish).not.toHaveBeenCalled()

    expect(await publishPushDigest(MONDAY_RUN)).toEqual(['2026-W49'])
    expect(mockPublish).toHaveBeenCalledOnce()
    const push = mockPublish.mock.calls[0]![0] as { title: string; message: string; sequenceId: string; priority: number }
    expect(push).toMatchObject({ title: 'Notices of the week of 2026-11-30', sequenceId: 'actually-relevant-week-2026-W49', priority: 2 })
    expect(push.message).toBe(`Issue sent: 1 (${siteProfile.upliftingEditionName} 1)\nPermanent bounce: 2`)
    for (const junk of [SUBMITTED, EMAIL, IP, LOG_LINE, 'Jane', 'Prisma']) expect(JSON.stringify(push)).not.toContain(junk)
  })

  it("publishes a week once, its slot counted on the publishing day; the new week's notices wait for their own Monday", async () => {
    await raise(bounce)
    await publishPushDigest(MONDAY_RUN)
    await publishPushDigest(MONDAY_RUN)
    expect(mockPublish).toHaveBeenCalledOnce()

    await raise(bounce, new Date('2026-12-08T10:00:00Z'))
    await publishPushDigest(new Date('2026-12-08T11:00:00Z'))
    expect(mockPublish).toHaveBeenCalledOnce()

    expect(await publishPushDigest(NEXT_MONDAY_RUN)).toEqual(['2026-W50'])
    expect((mockPublish.mock.calls[1]![0] as { message: string }).message).toBe('Permanent bounce: 1')

    const days = await prisma.noticePushDay.findMany({ orderBy: { day: 'asc' } })
    expect(days.map(d => [d.day.toISOString().slice(0, 10), d.kindSent])).toEqual([
      ['2026-12-07', { digest: 1 }],
      ['2026-12-14', { digest: 1 }],
    ])
  })

  it('sends nothing for a week no notice joined', async () => {
    expect(await publishPushDigest(MONDAY_RUN)).toEqual([])
    expect(mockPublish).not.toHaveBeenCalled()
    expect(await prisma.noticePushDay.count()).toBe(0)
  })
})
