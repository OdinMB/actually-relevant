import { describe, it, expect } from 'vitest'
import { prerenderWarning } from './prerenderChecks'

describe('prerenderWarning', () => {
  it('warns about a year in review that links to no story', () => {
    expect(prerenderWarning('/year/2026', '<main><div class="animate-pulse"></div></main>')).toContain('/year/2026')
  })

  it('passes a year in review that carries its stories', () => {
    expect(prerenderWarning('/year/2026', '<a class="block" href="/stories/a-story">Headline</a>')).toBeNull()
  })

  it('checks no other route', () => {
    expect(prerenderWarning('/about', '<main></main>')).toBeNull()
  })
})
