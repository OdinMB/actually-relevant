import { describe, expect, it } from 'vitest'
import { liveAddress, liveRefusal, loginOf } from './live.js'

const PASSWORD = 'notarealpassword0000'
const ADDRESS = `postgresql://eval_reader:${PASSWORD}@dpg-example-a.frankfurt-postgres.render.com/actually_relevant`

describe('liveRefusal', () => {
  it('refuses inside Claude Code, also an unwatched run', () => {
    expect(liveRefusal({ CLAUDECODE: '1' }, true, 'win32')).toMatch(/Claude Code/)
    expect(liveRefusal({ CLAUDE_UNWATCHED: '1' }, true, 'win32')).toMatch(/Claude Code/)
  })

  it('refuses without a terminal and off Windows', () => {
    expect(liveRefusal({}, false, 'win32')).toMatch(/terminal/)
    expect(liveRefusal({}, true, 'linux')).toMatch(/Windows/)
  })

  it('lets the owner run it at his own Windows terminal', () => {
    expect(liveRefusal({}, true, 'win32')).toBeNull()
  })
})

describe('liveAddress', () => {
  it('takes a remote address with a login and a password and requires TLS', () => {
    const url = new URL(liveAddress(`  ${ADDRESS}\r\n`))
    expect(url.searchParams.get('sslmode')).toBe('require')
    expect(url.username).toBe('eval_reader')
    expect(url.pathname).toBe('/actually_relevant')
  })

  it('overrides a weaker sslmode and keeps other options', () => {
    const url = new URL(liveAddress(`${ADDRESS}?sslmode=prefer&application_name=x`))
    expect(url.searchParams.get('sslmode')).toBe('require')
    expect(url.searchParams.get('application_name')).toBe('x')
  })

  it.each([
    ['', /empty/],
    ['some text the owner had copied', /more than one/],
    [`${ADDRESS}\n${ADDRESS}`, /more than one/],
    [PASSWORD, /not an address/],
    [`https://eval_reader:${PASSWORD}@example.com/db`, /postgresql/],
    ['postgresql://dpg-example-a.frankfurt-postgres.render.com/actually_relevant', /no login or no password/],
    [`postgresql://eval_reader:${PASSWORD}@dpg-example-a.frankfurt-postgres.render.com/`, /no database/],
    [`postgresql://postgres:${PASSWORD}@localhost:5432/actually_relevant`, /this machine/],
  ])('refuses %j without repeating it', (pasted, why) => {
    let message = ''
    try {
      liveAddress(pasted)
    } catch (err) {
      message = (err as Error).message
    }
    expect(message).toMatch(why)
    expect(message).not.toContain(PASSWORD)
    expect(message).not.toContain('render.com')
  })

  it('prints only the login of an address', () => {
    expect(loginOf(liveAddress(ADDRESS))).toBe('eval_reader')
  })
})
