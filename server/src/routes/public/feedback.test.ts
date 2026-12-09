import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { createHmac } from 'crypto'
import { TEST_API_KEY } from '../../test/helpers.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: any, _res: any, next: any) => next(),
}))

// Deterministic form tokens: only 'valid-token' verifies, and only for the feedback form.
const mockFormToken = vi.hoisted(() => ({
  issueFormToken: vi.fn((form: string) => `issued-${form}`),
  verifyFormToken: vi.fn((t: string | undefined | null, form: string) => ({ ok: t === 'valid-token' && form === 'feedback' })),
}))
vi.mock('../../lib/formToken.js', () => mockFormToken)

const mockVerifyTurnstile = vi.hoisted(() => vi.fn())
vi.mock('../../lib/turnstile.js', () => ({
  verifyTurnstile: (...args: any[]) => mockVerifyTurnstile(...args),
}))

const mockPrisma = vi.hoisted(() => ({
  feedback: {
    create: vi.fn(),
  },
  story: {
    findUnique: vi.fn(),
  },
  overview: {
    findUnique: vi.fn(),
  },
  $disconnect: vi.fn(),
}))

vi.mock('../../lib/prisma.js', () => ({ default: mockPrisma }))

// The owner's ping (.context/admin-notices.md, "Push"): what the route hands notify() is checked here
const mockNotify = vi.hoisted(() => vi.fn())
vi.mock('../../lib/notify.js', () => ({ notify: mockNotify }))
const mockIsStaffEmail = vi.hoisted(() => vi.fn())
vi.mock('../../services/noticeGoodNews.js', () => ({ isStaffEmail: mockIsStaffEmail }))

// The overview's report rules are overviewReport.ts's (its db test); here only what the route does with the answer
const mockOverviewReport = vi.hoisted(() => vi.fn())
vi.mock('../../services/overviewReport.js', () => ({
  overviewReport: (...args: unknown[]) => mockOverviewReport(...args),
}))
vi.mock('../../services/crawler.js', () => ({
  crawlFeed: vi.fn(),
  crawlAllDueFeeds: vi.fn(),
  crawlUrl: vi.fn(),
}))

// The real hash, behind a spy, so one test can make it report a missing secret.
vi.mock('../../lib/feedbackIpHash.js', async importOriginal => {
  const actual = await importOriginal<typeof import('../../lib/feedbackIpHash.js')>()
  return { hashFeedbackIp: vi.fn(actual.hashFeedbackIp) }
})

const TEST_IP_HASH_SECRET = 'test-feedback-ip-hash-secret'

// Set before the app (and config) load; dotenv/config never overrides a set variable.
process.env.PUBLIC_API_KEY = TEST_API_KEY
process.env.FEEDBACK_IP_HASH_SECRET = TEST_IP_HASH_SECRET
process.env.TRUST_PROXY = '1'

const { default: app } = await import('../../app.js')
const { hashFeedbackIp } = await import('../../lib/feedbackIpHash.js')

/** A submission that passes the bot gate unless the body overrides its tokens. */
function post(body: Record<string, unknown>) {
  return request(app)
    .post('/api/feedback')
    .send({ formToken: 'valid-token', turnstileToken: 'ts-token', ...body })
}

describe('Public Feedback API', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockVerifyTurnstile.mockResolvedValue('ok')
    mockNotify.mockResolvedValue(undefined)
    mockIsStaffEmail.mockResolvedValue(false)
  })

  describe('GET /api/feedback/token', () => {
    it('issues an uncached form token for the feedback form', async () => {
      const res = await request(app).get('/api/feedback/token')

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ token: 'issued-feedback' })
      expect(res.headers['cache-control']).toBe('no-store')
      expect(mockFormToken.issueFormToken).toHaveBeenCalledWith('feedback')
    })
  })

  describe('POST /api/feedback', () => {
    it('creates feedback successfully', async () => {
      mockPrisma.feedback.create.mockResolvedValue({
        id: 'fb-1',
        category: 'general',
        message: 'Great site!',
        email: null,
        status: 'unread',
      })

      const res = await post({ category: 'general', message: 'Great site!' })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(mockPrisma.feedback.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          category: 'general',
          message: 'Great site!',
          email: null,
          ipHash: expect.any(String),
        }),
      })
    })

    it('accepts feedback with email', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-2' })

      const res = await post({ category: 'bug', message: 'Something broke', email: 'user@test.com' })

      expect(res.status).toBe(200)
      expect(mockPrisma.feedback.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          category: 'bug',
          email: 'user@test.com',
        }),
      })
    })

    it('silently rejects honeypot submissions', async () => {
      const res = await post({ category: 'general', message: 'Bot message', website: 'http://spam.com' })

      expect(res.status).toBe(200)
      expect(res.body.success).toBe(true)
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
      expect(hashFeedbackIp).not.toHaveBeenCalled()
      expect(mockVerifyTurnstile).not.toHaveBeenCalled()
    })

    it('returns 400 for missing category', async () => {
      const res = await post({ message: 'No category' })

      expect(res.status).toBe(400)
    })

    it('returns 400 for empty message', async () => {
      const res = await post({ category: 'general', message: '' })

      expect(res.status).toBe(400)
    })

    it('returns 400 for invalid category', async () => {
      const res = await post({ category: 'invalid', message: 'Test' })

      expect(res.status).toBe(400)
    })

    it('returns 400 for invalid email format', async () => {
      const res = await post({ category: 'general', message: 'Test', email: 'not-an-email' })

      expect(res.status).toBe(400)
    })

    it('returns 400 for message exceeding max length', async () => {
      const res = await post({ category: 'general', message: 'a'.repeat(2001) })

      expect(res.status).toBe(400)
    })

    it('stores the HMAC of the visitor IP under the secret', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-3' })

      await post({ category: 'general', message: 'Test' }).set('X-Forwarded-For', '198.51.100.4')

      const call = mockPrisma.feedback.create.mock.calls[0][0]
      expect(call.data.ipHash).toBe(createHmac('sha256', TEST_IP_HASH_SECRET).update('198.51.100.4').digest('hex'))
    })

    it('refuses with 503 and stores nothing when the hash secret is missing', async () => {
      vi.mocked(hashFeedbackIp).mockReturnValueOnce(null)

      const res = await post({ category: 'general', message: 'Test' })

      expect(res.status).toBe(503)
      expect(res.body.error).toEqual(expect.any(String))
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('treats empty email string as null', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-4' })

      await post({ category: 'general', message: 'Test', email: '' })

      expect(mockPrisma.feedback.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ email: null }),
      })
    })

    it('stores no story for feedback sent without one', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-5' })
      await post({ category: 'general', message: 'Test' })
      expect(mockPrisma.story.findUnique).not.toHaveBeenCalled()
      expect(mockPrisma.feedback.create.mock.calls[0][0].data.storyId).toBeNull()
    })
  })

  describe('POST /api/feedback bot gate', () => {
    it.each([
      ['missing', undefined],
      ['invalid', 'forged-token'],
    ])('silently accepts a %s form token and stores nothing', async (_label, formToken) => {
      const res = await post({ category: 'general', message: 'Test', formToken })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ success: true })
      expect(mockVerifyTurnstile).not.toHaveBeenCalled()
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('checks the form token against the feedback form, so a signup token does not pass', async () => {
      await post({ category: 'general', message: 'Test' })
      expect(mockFormToken.verifyFormToken).toHaveBeenCalledWith('valid-token', 'feedback')
    })

    it('verifies Turnstile with the visitor IP, skipping it while no secret is set', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-8' })

      await post({ category: 'general', message: 'Test' }).set('X-Forwarded-For', '198.51.100.4')

      expect(mockVerifyTurnstile).toHaveBeenCalledWith('ts-token', '198.51.100.4', { skipWithoutSecret: true })
      expect(mockPrisma.feedback.create).toHaveBeenCalled()
    })

    it('tells a visitor who fails the human check, and stores nothing', async () => {
      mockVerifyTurnstile.mockResolvedValue('failed')

      const res = await post({ category: 'general', message: 'Test' })

      expect(res.status).toBe(200)
      expect(res.body).toEqual({ success: false, message: "We couldn't verify that you're human. Please try again." })
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('refuses while siteverify is unreachable (fail closed), and stores nothing', async () => {
      mockVerifyTurnstile.mockResolvedValue('unavailable')

      const res = await post({ category: 'general', message: 'Test' })

      expect(res.body).toEqual({ success: false, message: 'Feedback is unavailable right now. Please try again later.' })
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('rejects an overlong Turnstile token', async () => {
      const res = await post({ category: 'general', message: 'Test', turnstileToken: 'a'.repeat(4097) })
      expect(res.status).toBe(400)
    })
  })

  describe('POST /api/feedback with a story ("Report an error")', () => {
    it('stores a correction tied to the story it was sent from', async () => {
      mockPrisma.story.findUnique.mockResolvedValue({ id: 'story-1' })
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-6' })

      const res = await post({ category: 'correction', message: 'The date is wrong', storyId: 'story-1' })

      expect(res.status).toBe(200)
      expect(mockPrisma.story.findUnique).toHaveBeenCalledWith({ where: { id: 'story-1' }, select: { id: true, title: true, sourceTitle: true } })
      expect(mockPrisma.feedback.create).toHaveBeenCalledWith({
        data: expect.objectContaining({ category: 'correction', message: 'The date is wrong', storyId: 'story-1' }),
      })
    })

    it('refuses a story that does not exist, and stores nothing', async () => {
      mockPrisma.story.findUnique.mockResolvedValue(null)

      const res = await post({ category: 'correction', message: 'Wrong', storyId: 'nope' })

      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'That story does not exist.' })
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('accepts the correction category without a story too', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-7' })
      const res = await post({ category: 'correction', message: 'A typo on the about page' })
      expect(res.status).toBe(200)
    })

    it('rejects an overlong story id', async () => {
      const res = await post({ category: 'correction', message: 'x', storyId: 'a'.repeat(101) })
      expect(res.status).toBe(400)
      expect(mockPrisma.story.findUnique).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/feedback with an ongoing story ("Report an error" on its page)', () => {
    it('stores the report with the overview, and whether it queues the review', async () => {
      mockOverviewReport.mockResolvedValue({ queuesReview: true })
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-8' })

      const res = await post({ category: 'correction', message: 'The count is old', overviewId: 'o1' })

      expect(res.status).toBe(200)
      expect(mockOverviewReport).toHaveBeenCalledWith('o1')
      expect(mockPrisma.feedback.create.mock.calls[0][0].data).toMatchObject({ overviewId: 'o1', queuesReview: true, storyId: null })
    })

    it('stores a later report that queues nothing', async () => {
      mockOverviewReport.mockResolvedValue({ queuesReview: false })
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-9' })

      await post({ category: 'correction', message: 'Still old', overviewId: 'o1' })

      expect(mockPrisma.feedback.create.mock.calls[0][0].data).toMatchObject({ overviewId: 'o1', queuesReview: false })
    })

    it('refuses an overview that is not public (hidden, or switched off since the page loaded) with a message the form shows, and stores nothing', async () => {
      mockOverviewReport.mockResolvedValue(null)

      const res = await post({ category: 'correction', message: 'Wrong', overviewId: 'hidden' })

      // The form shows a refusal's own message (as for the human check), not its generic error
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ success: false, message: expect.any(String) })
      expect(mockPrisma.feedback.create).not.toHaveBeenCalled()
    })

    it('stores feedback without an overview as queuing nothing, and asks nothing about overviews', async () => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-10' })
      await post({ category: 'general', message: 'Hi' })
      expect(mockOverviewReport).not.toHaveBeenCalled()
      expect(mockPrisma.feedback.create.mock.calls[0][0].data).toMatchObject({ overviewId: null, queuesReview: false })
    })
  })

  describe("POST /api/feedback: the owner's ping", () => {
    const READER_MESSAGE = 'The date in the second paragraph is wrong'
    const READER_EMAIL = 'reader@example.com'

    beforeEach(() => {
      mockPrisma.feedback.create.mockResolvedValue({ id: 'fb-20' })
      mockIsStaffEmail.mockResolvedValue(false)
    })

    it("fills its push with the category only, and whether the address is one of our own accounts'", async () => {
      await post({ category: 'bug', message: READER_MESSAGE, email: READER_EMAIL })
      expect((await notice()).pushFill).toEqual({ name: 'bug', who: 'reader' })
      expect(mockIsStaffEmail).toHaveBeenCalledWith(READER_EMAIL)

      mockNotify.mockClear()
      mockIsStaffEmail.mockResolvedValue(true)
      await post({ category: 'general', message: READER_MESSAGE, email: 'editor@example.com' })
      expect((await notice()).pushFill).toEqual({ name: 'general', who: 'staff' })

      mockNotify.mockClear()
      mockIsStaffEmail.mockRejectedValue(new Error('db down'))
      await post({ category: 'general', message: READER_MESSAGE })
      expect((await notice()).pushFill).toEqual({ name: 'general', who: 'reader' })
    })

    /** The one notice the stored submission raised. */
    async function notice() {
      await vi.waitFor(() => expect(mockNotify).toHaveBeenCalledOnce())
      return mockNotify.mock.calls[0]![0]
    }

    it("names a story's correction by its category and the story's title, never by the reader's words or address", async () => {
      mockPrisma.story.findUnique.mockResolvedValue({ id: 'story-1', title: 'Rivers return', sourceTitle: 'Source headline' })
      await post({ category: 'correction', message: READER_MESSAGE, email: READER_EMAIL, storyId: 'story-1' })

      const n = await notice()
      expect(n).toMatchObject({
        source: 'feedback',
        severity: 'info',
        kind: 'reader_feedback',
        title: 'Reader feedback: Report an error',
        message: 'Rivers return',
        link: '/admin/feedback',
      })
      expect(n.dedupeKey ?? null).toBeNull()
      expect(JSON.stringify(n)).not.toContain(READER_MESSAGE)
      expect(JSON.stringify(n)).not.toContain(READER_EMAIL)
    })

    it("falls back to the story's source title before it has a title of ours", async () => {
      mockPrisma.story.findUnique.mockResolvedValue({ id: 'story-1', title: null, sourceTitle: 'Source headline' })
      await post({ category: 'correction', message: READER_MESSAGE, storyId: 'story-1' })
      expect((await notice()).message).toBe('Source headline')
    })

    it("names an ongoing story's report by the ongoing story's title", async () => {
      mockOverviewReport.mockResolvedValue({ queuesReview: false })
      mockPrisma.overview.findUnique.mockResolvedValue({ title: 'Drought in the Horn of Africa' })
      await post({ category: 'correction', message: READER_MESSAGE, overviewId: 'o1' })

      expect((await notice()).message).toBe('Drought in the Horn of Africa')
      expect(mockPrisma.overview.findUnique).toHaveBeenCalledWith({ where: { id: 'o1' }, select: { title: true } })
    })

    it('says "No story" for general feedback, with its category', async () => {
      await post({ category: 'suggestion', message: READER_MESSAGE, email: READER_EMAIL })
      const n = await notice()
      expect(n).toMatchObject({ title: 'Reader feedback: Suggestion', message: 'No story' })
      expect(JSON.stringify(n)).not.toContain(READER_MESSAGE)
    })

    it('still pings, with "No story", when the ongoing story cannot be read', async () => {
      mockOverviewReport.mockResolvedValue({ queuesReview: false })
      mockPrisma.overview.findUnique.mockRejectedValue(new Error('db down'))
      await post({ category: 'correction', message: READER_MESSAGE, overviewId: 'o1' })
      expect((await notice()).message).toBe('No story')
    })

    it('answers the reader without waiting for the ping, and a failing ping changes nothing', async () => {
      mockNotify.mockRejectedValue(new Error('contract broken'))
      const res = await post({ category: 'general', message: 'Hi' })
      expect(res.body).toEqual({ success: true })
    })

    it.each([
      ['a honeypot', { website: 'http://spam.com' }],
      ['a missing form token', { formToken: undefined }],
    ])('pings nothing for %s', async (_label, body) => {
      await post({ category: 'general', message: 'Bot', ...body })
      expect(mockNotify).not.toHaveBeenCalled()
    })

    it('pings nothing when the human check fails', async () => {
      mockVerifyTurnstile.mockResolvedValue('failed')
      await post({ category: 'general', message: 'Bot' })
      expect(mockNotify).not.toHaveBeenCalled()
    })
  })
})
