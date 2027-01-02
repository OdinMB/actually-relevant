import { describe, it, expect, vi } from 'vitest'
import request from 'supertest'
import { authHeader } from '../../test/helpers.js'

vi.mock('express-rate-limit', () => ({
  default: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}))

const mockGetApiUsage = vi.hoisted(() => vi.fn())
vi.mock('../../services/apiUsage.js', () => ({ recordUsage: vi.fn(), getApiUsage: mockGetApiUsage }))
vi.mock('../../lib/prisma.js', () => ({ default: { $disconnect: vi.fn() } }))

const { default: app } = await import('../../app.js')

describe('GET /api/admin/api-usage', () => {
  it('answers the asked number of days, 30 by default', async () => {
    mockGetApiUsage.mockResolvedValue({ days: [] })
    const res = await request(app).get('/api/admin/api-usage').set(authHeader())
    expect(res.body).toEqual({ days: [] })
    await request(app).get('/api/admin/api-usage?days=7').set(authHeader()).expect(200)
    expect(mockGetApiUsage.mock.calls).toEqual([[30], [7]])
  })

  it('refuses a range it does not know, and a visitor', async () => {
    await request(app).get('/api/admin/api-usage?days=9999').set(authHeader()).expect(400)
    await request(app).get('/api/admin/api-usage').expect(401)
  })
})
