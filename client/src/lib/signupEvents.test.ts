import { describe, it, expect, vi, beforeEach } from 'vitest'
import { siteStats } from './analytics'
import { countSignup } from './signupEvents'

const countEvent = vi.spyOn(siteStats, 'event')

beforeEach(() => countEvent.mockClear())

describe('countSignup', () => {
  it('counts a signup with its surface and nothing else', () => {
    countSignup('story_end')
    expect(countEvent.mock.calls).toEqual([['Newsletter sign-up', { place: 'story_end' }]])
  })

  it('counts a form with no named surface as other', () => {
    countSignup()
    expect(countEvent).toHaveBeenCalledWith('Newsletter sign-up', { place: 'other' })
  })
})
