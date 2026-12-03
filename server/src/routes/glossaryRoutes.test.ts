import { describe, it, expect, vi, beforeEach } from 'vitest'
import request from 'supertest'
import { authHeader } from '../test/helpers.js'
import { NotFoundError } from '../utils/errors.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}))
vi.mock('../services/crawler.js', () => ({ crawlFeed: vi.fn(), crawlAllDueFeeds: vi.fn(), crawlUrl: vi.fn() }))

// What each read returns is glossaryPublic's and glossaryAdmin's (buildGlossary.db.test.ts); here, what each route answers
const mockPublic = vi.hoisted(() => ({ servedGlossaryList: vi.fn(), servedGlossaryPage: vi.fn(), servedStoryGlossary: vi.fn() }))
vi.mock('../services/glossaryPublic.js', () => mockPublic)
const mockAdmin = vi.hoisted(() => ({ adminGlossary: vi.fn(), adminGlossaryMatches: vi.fn(), removeGlossaryEntry: vi.fn(), removeGlossaryMatch: vi.fn() }))
vi.mock('../services/glossaryAdmin.js', () => mockAdmin)

const { default: app } = await import('../app.js')

beforeEach(() => vi.clearAllMocks())

describe('the public glossary routes', () => {
  it('answers the index, cached for the list time', async () => {
    mockPublic.servedGlossaryList.mockResolvedValue({ on: true, entries: [{ slug: 'el-nino', headword: 'El Niño', stories: 3 }] })
    const res = await request(app).get('/api/glossary')
    expect(res.status).toBe(200)
    expect(res.body.entries[0].slug).toBe('el-nino')
    expect(res.headers['cache-control']).toMatch(/^public, max-age=\d+$/)
  })

  it("answers a shown entry's page, and 404 uncached for one not shown", async () => {
    mockPublic.servedGlossaryPage.mockResolvedValueOnce({ slug: 'el-nino', headword: 'El Niño' })
    expect((await request(app).get('/api/glossary/el-nino')).body).toEqual({ slug: 'el-nino', headword: 'El Niño' })
    mockPublic.servedGlossaryPage.mockResolvedValueOnce(null)
    const missing = await request(app).get('/api/glossary/nothing')
    expect(missing.status).toBe(404)
    expect(missing.headers['cache-control']).toBe('no-store')
  })

  it("answers a story's entries", async () => {
    mockPublic.servedStoryGlossary.mockResolvedValue({ entries: [] })
    const res = await request(app).get('/api/stories/some-story/glossary')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ entries: [] })
    expect(mockPublic.servedStoryGlossary).toHaveBeenCalledWith('some-story')
  })
})

describe('the admin glossary routes', () => {
  it('need a signed-in editor', async () => {
    expect((await request(app).get('/api/admin/glossary')).status).toBe(401)
  })

  it("answer the list and an entry's stories", async () => {
    mockAdmin.adminGlossary.mockResolvedValue({ on: false, entries: [], terms: 0, storiesNamed: 0 })
    mockAdmin.adminGlossaryMatches.mockResolvedValue([])
    expect((await request(app).get('/api/admin/glossary').set(authHeader())).body).toEqual({ on: false, entries: [], terms: 0, storiesNamed: 0 })
    expect((await request(app).get('/api/admin/glossary/e1/matches').set(authHeader())).body).toEqual([])
    expect(mockAdmin.adminGlossaryMatches).toHaveBeenCalledWith('e1')
  })

  it('remove an entry or a match as the signed-in editor, 404 when there is none', async () => {
    expect((await request(app).post('/api/admin/glossary/e1/remove').set(authHeader())).status).toBe(204)
    expect(mockAdmin.removeGlossaryEntry).toHaveBeenCalledWith('e1', expect.any(String))
    expect((await request(app).post('/api/admin/glossary/matches/m1/remove').set(authHeader())).status).toBe(204)
    expect(mockAdmin.removeGlossaryMatch).toHaveBeenCalledWith('m1', expect.any(String))
    mockAdmin.removeGlossaryEntry.mockRejectedValueOnce(new NotFoundError('Glossary entry not found'))
    const missing = await request(app).post('/api/admin/glossary/nope/remove').set(authHeader())
    expect(missing.status).toBe(404)
    expect(missing.body.error).toBe('Glossary entry not found')
  })
})
