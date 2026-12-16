import { describe, it, expect, afterAll, beforeEach } from 'vitest'
import express from 'express'
import request from 'supertest'
import { apiLimiter, crawlerLimiter, expensiveOpLimiter, authLimiter, refreshLimiter } from './rateLimit.js'
import { config } from '../config.js'

describe('Rate Limiters', () => {
  it('exports apiLimiter', () => {
    expect(apiLimiter).toBeDefined()
    expect(typeof apiLimiter).toBe('function')
  })

  it('exports expensiveOpLimiter', () => {
    expect(expensiveOpLimiter).toBeDefined()
    expect(typeof expensiveOpLimiter).toBe('function')
  })

  it('exports authLimiter', () => {
    expect(authLimiter).toBeDefined()
    expect(typeof authLimiter).toBe('function')
  })

  it('exports refreshLimiter', () => {
    expect(refreshLimiter).toBeDefined()
    expect(typeof refreshLimiter).toBe('function')
  })

  it('defaults the keyed limit to ten times the per-IP limit', () => {
    expect(config.rateLimit.publicApiKeyMax).toBe(config.rateLimit.publicMax * 10)
  })
})

describe('apiLimiter and PUBLIC_API_KEY', () => {
  const original = { publicMax: config.rateLimit.publicMax, publicApiKeyMax: config.rateLimit.publicApiKeyMax, key: process.env.PUBLIC_API_KEY }

  afterAll(() => {
    config.rateLimit.publicMax = original.publicMax
    config.rateLimit.publicApiKeyMax = original.publicApiKeyMax
    if (original.key !== undefined) process.env.PUBLIC_API_KEY = original.key
    else delete process.env.PUBLIC_API_KEY
  })

  it('gives a request with the valid key its own larger budget; a wrong key counts as no key', async () => {
    // One limiter instance (and store) for the whole sequence, as in production
    config.rateLimit.publicMax = 2
    config.rateLimit.publicApiKeyMax = 4
    process.env.PUBLIC_API_KEY = 'partner-key-123'
    const app = express()
    app.use(apiLimiter)
    app.get('/x', (_req, res) => {
      res.json({ ok: true })
    })

    const anonymous = () => request(app).get('/x')
    const keyed = () => request(app).get('/x').set('Authorization', 'Bearer partner-key-123')
    const wrongKey = () => request(app).get('/x').set('Authorization', 'Bearer not-the-key')

    // Without a key: the per-IP limit, as before
    expect((await anonymous()).status).toBe(200)
    const second = await anonymous()
    expect(second.status).toBe(200)
    expect(second.headers['ratelimit-limit']).toBe('2')
    expect((await anonymous()).status).toBe(429)

    // A wrong key is an ordinary request: same IP bucket, already spent
    expect((await wrongKey()).status).toBe(429)

    // The valid key: its own budget, not the spent IP bucket
    for (let i = 0; i < 4; i++) {
      const res = await keyed()
      expect(res.status).toBe(200)
      expect(res.headers['ratelimit-limit']).toBe('4')
    }
    expect((await keyed()).status).toBe(429)
  })
})

describe('crawlerLimiter', () => {
  const original = { crawlerMax: config.rateLimit.crawlerMax, key: process.env.PUBLIC_API_KEY }
  const GPTBOT = 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)'
  const CLAUDEBOT = 'Mozilla/5.0 (compatible; ClaudeBot/1.0; +claudebot@anthropic.com)'
  const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'

  afterAll(() => {
    config.rateLimit.crawlerMax = original.crawlerMax
    if (original.key !== undefined) process.env.PUBLIC_API_KEY = original.key
    else delete process.env.PUBLIC_API_KEY
  })

  beforeEach(async () => {
    // One limiter and store for the module, as in production: empty the buckets these tests use
    for (const key of ['crawler:openai', 'crawler:anthropic', 'crawler:other:198.51.100.1', 'crawler:other:198.51.100.2']) await crawlerLimiter.resetKey(key)
  })

  function buildApp() {
    const app = express()
    app.set('trust proxy', 1)
    app.use(crawlerLimiter)
    app.get('/story-page/:slug', (_req, res) => {
      res.send('<html></html>')
    })
    app.get('/stories', (_req, res) => {
      res.json({ data: [] })
    })
    app.get('/feed', (_req, res) => {
      res.type('application/rss+xml').send('<rss/>')
    })
    return app
  }

  it('holds a crawler family to one budget across all its addresses, page views included', async () => {
    config.rateLimit.crawlerMax = 2
    const app = buildApp()
    const fromIp = (ip: string, path: string) => request(app).get(path).set('User-Agent', GPTBOT).set('X-Forwarded-For', ip)

    expect((await fromIp('198.51.100.1', '/story-page/a')).status).toBe(200)
    expect((await fromIp('198.51.100.2', '/stories')).status).toBe(200)
    const third = await fromIp('198.51.100.3', '/story-page/b')
    expect(third.status).toBe(429)
    expect(third.headers['retry-after']).toBeDefined()

    // Another family has its own budget
    expect((await request(app).get('/stories').set('User-Agent', CLAUDEBOT)).status).toBe(200)
  })

  it("gives an unlisted crawler its budget per address, so one cannot spend another's", async () => {
    config.rateLimit.crawlerMax = 1
    const app = buildApp()
    const other = (ip: string) => request(app).get('/stories').set('User-Agent', 'SomeNewBot/0.1').set('X-Forwarded-For', ip)
    expect((await other('198.51.100.1')).status).toBe(200)
    expect((await other('198.51.100.1')).status).toBe(429)
    expect((await other('198.51.100.2')).status).toBe(200)
  })

  it('never holds browsers, search engines, link previews, feeds or the partner key', async () => {
    config.rateLimit.crawlerMax = 1
    process.env.PUBLIC_API_KEY = 'partner-key-123'
    const app = buildApp()
    for (let i = 0; i < 3; i++) {
      expect((await request(app).get('/story-page/a').set('User-Agent', BROWSER)).status).toBe(200)
      expect(
        (await request(app).get('/story-page/a').set('User-Agent', 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)')).status,
      ).toBe(200)
      expect((await request(app).get('/story-page/a').set('User-Agent', 'facebookexternalhit/1.1')).status).toBe(200)
      expect((await request(app).get('/stories').set('User-Agent', 'python-requests/2.32.3')).status).toBe(200)
      expect((await request(app).get('/stories').set('User-Agent', 'curl/8.5.0')).status).toBe(200)
    }
    // The family's budget is spent on the first call; feeds and keyed calls still pass
    expect((await request(app).get('/stories').set('User-Agent', GPTBOT)).status).toBe(200)
    expect((await request(app).get('/stories').set('User-Agent', GPTBOT)).status).toBe(429)
    expect((await request(app).get('/feed').set('User-Agent', GPTBOT)).status).toBe(200)
    expect((await request(app).get('/stories').set('User-Agent', GPTBOT).set('Authorization', 'Bearer partner-key-123')).status).toBe(200)
  })
})
