import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import { authHeader, TEST_API_KEY, TEST_JWT_SECRET } from '../../test/helpers.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}))

// The services run for real over a mocked database, so a field that leaks the topic or token would show here
const mockPrisma = vi.hoisted(() => ({
  noticePushSetting: { findMany: vi.fn(), findUnique: vi.fn(), upsert: vi.fn() },
  noticePushDay: { findUnique: vi.fn(), findFirst: vi.fn(), upsert: vi.fn() },
  $disconnect: vi.fn(),
}))
vi.mock('../../lib/prisma.js', () => ({ default: mockPrisma }))
vi.mock('../../services/crawler.js', () => ({ crawlFeed: vi.fn(), crawlAllDueFeeds: vi.fn(), crawlUrl: vi.fn() }))

const mockPublish = vi.hoisted(() => vi.fn())
vi.mock('../../lib/ntfy.js', () => ({ publishNtfy: mockPublish }))

process.env.PUBLIC_API_KEY = TEST_API_KEY

const { default: app } = await import('../../app.js')
const { NOTICE_KIND_IDS } = await import('../../lib/noticeKinds.js')

const TOPIC = 'secret-topic-7f3a9c'
const TOKEN = 'tk_secret_token_0b1d'

function editorHeader() {
  const token = jwt.sign({ userId: 'test-editor-id', email: 'editor@test.com', role: 'editor' }, TEST_JWT_SECRET, { expiresIn: '15m' })
  return { Authorization: `Bearer ${token}` }
}

describe('Admin notice push API', () => {
  const env = { topic: process.env.NTFY_TOPIC, token: process.env.NTFY_TOKEN }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NTFY_TOPIC = TOPIC
    process.env.NTFY_TOKEN = TOKEN
    mockPrisma.noticePushSetting.findMany.mockResolvedValue([])
    mockPrisma.noticePushDay.findUnique.mockResolvedValue({ sent: 3 })
    mockPrisma.noticePushDay.findFirst.mockResolvedValue({ lastFailureAt: new Date('2026-12-06T09:00:00Z'), lastFailure: 'HTTP 401' })
    mockPrisma.noticePushDay.upsert.mockResolvedValue({})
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

  it('refuses editors on every route', async () => {
    expect((await request(app).get('/api/admin/notice-push').set(editorHeader())).status).toBe(403)
    expect((await request(app).put('/api/admin/notice-push/kinds/job_failed').set(editorHeader()).send({ enabled: true, priority: 3 })).status).toBe(403)
    expect((await request(app).post('/api/admin/notice-push/test').set(editorHeader())).status).toBe(403)
    expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    expect(mockPublish).not.toHaveBeenCalled()
  })

  describe('GET /api/admin/notice-push', () => {
    it('returns the status and every kind, and never the topic or the token', async () => {
      const res = await request(app).get('/api/admin/notice-push').set(authHeader())

      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({
        configured: true,
        cap: { sent: 3, limit: 50 },
        lastFailure: { at: '2026-12-06T09:00:00.000Z', reason: 'HTTP 401' },
      })
      expect(res.body.kinds.map((k: { kind: string }) => k.kind)).toEqual(NOTICE_KIND_IDS)
      expect(res.text).not.toContain(TOPIC)
      expect(res.text).not.toContain(TOKEN)
    })

    it('reports not configured without a topic', async () => {
      delete process.env.NTFY_TOPIC
      const res = await request(app).get('/api/admin/notice-push').set(authHeader())
      expect(res.body.configured).toBe(false)
    })
  })

  describe('PUT /api/admin/notice-push/kinds/:kind', () => {
    it('saves the override with the admin who made it', async () => {
      mockPrisma.noticePushSetting.upsert.mockResolvedValue({
        kind: 'podcast_ready',
        enabled: true,
        priority: 2,
        updatedAt: new Date(),
        updatedBy: { name: 'Admin' },
      })

      const res = await request(app).put('/api/admin/notice-push/kinds/podcast_ready').set(authHeader()).send({ enabled: true, priority: 2 })

      expect(res.status).toBe(200)
      expect(res.body).toMatchObject({ kind: 'podcast_ready', enabled: true, priority: 2, isDefault: false, updatedBy: { name: 'Admin' } })
      expect(mockPrisma.noticePushSetting.upsert.mock.calls[0]![0].create).toMatchObject({ updatedById: 'test-admin-id' })
    })

    it.each([
      ['a priority above 5', { enabled: true, priority: 6 }],
      ['a priority below 1', { enabled: true, priority: 0 }],
      ['a fractional priority', { enabled: true, priority: 2.5 }],
      ['a string for enabled', { enabled: 'yes', priority: 3 }],
      ['a missing priority', { enabled: true }],
    ])('refuses %s', async (_label, body) => {
      const res = await request(app).put('/api/admin/notice-push/kinds/podcast_ready').set(authHeader()).send(body)
      expect(res.status).toBe(400)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })

    it('answers 404 for a kind outside the catalog', async () => {
      const res = await request(app).put('/api/admin/notice-push/kinds/retired_kind').set(authHeader()).send({ enabled: true, priority: 3 })
      expect(res.status).toBe(404)
      expect(mockPrisma.noticePushSetting.upsert).not.toHaveBeenCalled()
    })
  })

  describe('POST /api/admin/notice-push/test', () => {
    it('passes the result through', async () => {
      mockPublish.mockResolvedValueOnce({ ok: true })
      expect((await request(app).post('/api/admin/notice-push/test').set(authHeader())).body).toEqual({ ok: true })

      mockPublish.mockResolvedValueOnce({ ok: false, reason: 'HTTP 401' })
      const res = await request(app).post('/api/admin/notice-push/test').set(authHeader())
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ ok: false, reason: 'HTTP 401' })
    })

    it('answers 400 while no topic is set', async () => {
      delete process.env.NTFY_TOPIC
      const res = await request(app).post('/api/admin/notice-push/test').set(authHeader())
      expect(res.status).toBe(400)
      expect(mockPublish).not.toHaveBeenCalled()
    })
  })
})
