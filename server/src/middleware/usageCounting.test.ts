import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import express, { Router } from 'express'
import request from 'supertest'

const mockRecord = vi.hoisted(() => vi.fn<(event: unknown, from: { ip: string | undefined; program: string }) => void>())
vi.mock('../services/apiUsage.js', () => ({ recordUsage: mockRecord }))

const { countUsage } = await import('./usageCounting.js')

/** The app's shape where it matters: the counter at the app level, the routes in routers mounted below it. */
function buildApp() {
  const app = express()
  app.set('trust proxy', 1)
  app.use(countUsage)
  const stories = Router()
  stories.get('/', (_req, res) => {
    res.json({ data: [] })
  })
  stories.get('/:slug', (_req, res) => {
    res.json({ id: 'story-1' })
  })
  const api = Router()
  api.use('/stories', stories)
  app.use('/api', api)
  return app
}

/** Long enough for a response's `finish` handlers to have run. */
const settle = () => new Promise(resolve => setImmediate(resolve))

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubEnv('FRONTEND_URL', 'https://actuallyrelevant.news')
})

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('countUsage', () => {
  it('counts an outside call once its response has finished, by the route it was routed to, with its address and program', async () => {
    await request(buildApp())
      .get('/api/stories/a-story-slug')
      .set('Origin', 'https://news.example.org')
      .set('X-Forwarded-For', '198.51.100.23')
      .set('User-Agent', 'python-requests/2.32.3')
      .expect(200)
    await vi.waitFor(() => expect(mockRecord).toHaveBeenCalledTimes(1))
    expect(mockRecord).toHaveBeenCalledWith(
      { kind: 'api', route: '/api/stories/:slug', caller: 'news.example.org', status: 200 },
      { ip: '198.51.100.23', program: 'python-requests' },
    )
  })

  it("counts none of the caller's user agent details, query values or the requested slug", async () => {
    await request(buildApp())
      .get('/api/stories/jane-does-story?search=jane%20doe%20diagnosis&page=2')
      .set('Origin', 'https://news.example.org')
      .set('User-Agent', 'Mozilla/5.0 (JaneDoeLaptop)')
      .expect(200)
    await vi.waitFor(() => expect(mockRecord).toHaveBeenCalledTimes(1))
    const counted = JSON.stringify(mockRecord.mock.calls)
    for (const personal of ['JaneDoeLaptop', 'Mozilla', 'diagnosis', 'jane', 'page']) expect(counted).not.toContain(personal)
  })

  it('counts a widget load as a widget view, and nothing else', async () => {
    await request(buildApp()).get('/api/stories?pageSize=3&page=1&issueSlug=planet-climate&ref=widget').set('Origin', 'https://blog.example.com').expect(200)
    await vi.waitFor(() => expect(mockRecord).toHaveBeenCalledTimes(1))
    await settle()
    expect(mockRecord.mock.calls.map(([event]) => event)).toEqual([{ kind: 'widget', route: '/api/stories', caller: 'blog.example.com', status: 200 }])
  })

  it('counts nothing from the site FRONTEND_URL names', async () => {
    await request(buildApp()).get('/api/stories').set('Origin', 'https://actuallyrelevant.news').expect(200)
    await settle()
    expect(mockRecord).not.toHaveBeenCalled()
  })

  it('counts nothing for a browser sending Do Not Track or Global Privacy Control', async () => {
    await request(buildApp()).get('/api/stories').set('Origin', 'https://news.example.org').set('DNT', '1').expect(200)
    await request(buildApp()).get('/api/stories').set('Origin', 'https://news.example.org').set('Sec-GPC', '1').expect(200)
    await settle()
    expect(mockRecord).not.toHaveBeenCalled()
  })
})
