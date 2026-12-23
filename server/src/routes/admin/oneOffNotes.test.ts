import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { authHeader, TEST_API_KEY } from '../../test/helpers.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}))

// The service is tested against PostgreSQL (oneOffNotes.db.test.ts); here, the routes and their answers
const mockNotes = vi.hoisted(() => ({ listNotes: vi.fn(), createNote: vi.fn(), updateNote: vi.fn(), deleteNote: vi.fn() }))
vi.mock('../../lib/prisma.js', () => ({ default: { $disconnect: vi.fn() } }))
vi.mock('../../services/llm.js', () => ({ getLLMByTier: vi.fn(), rateLimitDelay: vi.fn() }))
vi.mock('../../services/oneOffNotes.js', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/oneOffNotes.js')>()),
  ...mockNotes,
}))

process.env.PUBLIC_API_KEY = TEST_API_KEY

const { default: app } = await import('../../app.js')
const { ConflictError, BadRequestError } = await import('../../utils/errors.js')

const NOTE = { body: 'Hello.', signedBy: 'Ana', targets: ['newsletter_full', 'podcast_uplifting'] }

describe('Admin one-off notes API', () => {
  beforeEach(() => vi.clearAllMocks())

  it('requires auth', async () => {
    expect((await request(app).get('/api/admin/notes')).status).toBe(401)
    expect(mockNotes.listNotes).not.toHaveBeenCalled()
  })

  it('lists the notes with the form limits', async () => {
    mockNotes.listNotes.mockResolvedValue({ notes: [], limits: { maxBodyChars: 1000, maxSignedByChars: 60 }, defaultSignedBy: 'Ana' })
    const res = await request(app).get('/api/admin/notes').set(authHeader())
    expect(res.status).toBe(200)
    expect(res.body.limits.maxBodyChars).toBe(1000)
  })

  it('creates a note (201), edits and deletes one', async () => {
    mockNotes.createNote.mockResolvedValue({ id: 'n1', ...NOTE })
    mockNotes.updateNote.mockResolvedValue({ id: 'n1', ...NOTE })
    mockNotes.deleteNote.mockResolvedValue({ deleted: true })

    expect((await request(app).post('/api/admin/notes').set(authHeader()).send(NOTE)).status).toBe(201)
    expect(mockNotes.createNote).toHaveBeenCalledWith(NOTE)
    expect((await request(app).put('/api/admin/notes/n1').set(authHeader()).send(NOTE)).status).toBe(200)
    expect(mockNotes.updateNote).toHaveBeenCalledWith('n1', NOTE)
    expect((await request(app).delete('/api/admin/notes/n1').set(authHeader())).body).toEqual({ deleted: true })
  })

  it('refuses a body without places, an unknown place or an unknown field, before the service', async () => {
    for (const body of [
      { ...NOTE, targets: [] },
      { ...NOTE, targets: ['newsletter_weekly'] },
      { ...NOTE, extra: true },
      { body: 'Hello.', targets: ['podcast_full'] },
    ]) {
      expect((await request(app).post('/api/admin/notes').set(authHeader()).send(body)).status, JSON.stringify(body)).toBe(400)
    }
    expect(mockNotes.createNote).not.toHaveBeenCalled()
  })

  it("answers the service's refusals with their status and reason", async () => {
    mockNotes.updateNote.mockRejectedValue(new ConflictError('An issue or episode has taken this note'))
    mockNotes.createNote.mockRejectedValue(new BadRequestError('The note is longer than 1000 characters'))
    const conflict = await request(app).put('/api/admin/notes/n1').set(authHeader()).send(NOTE)
    expect(conflict.status).toBe(409)
    expect(conflict.body.error).toMatch(/taken/)
    expect((await request(app).post('/api/admin/notes').set(authHeader()).send(NOTE)).body).toEqual({ error: 'The note is longer than 1000 characters' })
  })

  it('answers 500 with the route text on an unexpected failure', async () => {
    mockNotes.listNotes.mockRejectedValue(new Error('db down'))
    expect((await request(app).get('/api/admin/notes').set(authHeader())).body).toEqual({ error: 'Failed to fetch notes' })
  })
})
