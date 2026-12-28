import { describe, it, expect, vi, afterEach } from 'vitest'
import { countSignup, signupEventName, SIGNUP_SOURCES } from './signupEvents'

afterEach(() => {
  Reflect.deleteProperty(window, 'sa_event')
})

describe('countSignup', () => {
  it("sends only the source's event name to Simple Analytics", () => {
    const saEvent = vi.fn()
    Object.defineProperty(window, 'sa_event', { value: saEvent, configurable: true })
    countSignup('story_end')
    expect(saEvent).toHaveBeenCalledWith('newsletter_signup_story_end')
    expect(saEvent.mock.calls[0]).toHaveLength(1)
  })

  it('counts a form with no named surface as other', () => {
    const saEvent = vi.fn()
    Object.defineProperty(window, 'sa_event', { value: saEvent, configurable: true })
    countSignup()
    expect(saEvent).toHaveBeenCalledWith('newsletter_signup_other')
  })

  it('does nothing while the script is not loaded, and never throws', () => {
    expect(() => countSignup('home_button')).not.toThrow()
    Object.defineProperty(window, 'sa_event', {
      value: () => {
        throw new Error('blocked')
      },
      configurable: true,
    })
    expect(() => countSignup('home_button')).not.toThrow()
  })

  it.each([
    ['story_inline', 'newsletter_signup_story_inline'],
    ['issue_top', 'newsletter_signup_issue_top'],
    ['ongoing_inline', 'newsletter_signup_ongoing_inline'],
    ['glossary_inline', 'newsletter_signup_glossary_inline'],
  ] as const)('counts the signup boxes inside page content apart: %s', (source, eventName) => {
    const saEvent = vi.fn()
    Object.defineProperty(window, 'sa_event', { value: saEvent, configurable: true })
    countSignup(source)
    expect(saEvent).toHaveBeenCalledWith(eventName)
  })

  it('gives every source an event name Simple Analytics accepts', () => {
    for (const source of SIGNUP_SOURCES) expect(signupEventName(source)).toMatch(/^[a-z0-9_]{1,200}$/)
  })
})
