import { describe, it, expect } from 'vitest'
import { APIConnectionError, InternalServerError } from 'openai'
import { failureOfAnswer, failureOfError, noteFailedAttempt, sanitizedMessage, watchAttempts, type FailedAttempt } from './requestFailure.js'

describe('sanitizedMessage', () => {
  it('takes out keys and bearer tokens, markup and line breaks, and cuts a long message short', () => {
    expect(sanitizedMessage('Incorrect API key provided: sk-proj-abc123XYZ_-*** for Bearer eyJhbGciOi.x')).toBe('Incorrect API key provided: sk-… for Bearer …')
    expect(sanitizedMessage('<html><body><h1>503</h1>\n\n  Service   Unavailable</body></html>')).toBe('503 Service Unavailable')
    const long = sanitizedMessage('x'.repeat(500))
    expect(long.length).toBe(200)
    expect(long.endsWith('…')).toBe(true)
    expect(sanitizedMessage('y'.repeat(500), 300).length).toBe(300)
  })
})

describe('failureOfAnswer', () => {
  it("reads OpenAI's error body: the status, the type and code, the message", () => {
    const body = JSON.stringify({ error: { message: 'The model produced invalid content.', type: 'server_error', code: 'invalid_content' } })
    expect(failureOfAnswer(500, body)).toEqual({ status: 500, type: 'server_error/invalid_content', message: 'The model produced invalid content.' })
  })

  it('keeps the start of a body that is not an OpenAI error, as a proxy sends it, and names an empty one', () => {
    expect(failureOfAnswer(503, '<html>upstream busy</html>')).toEqual({ status: 503, type: 'http', message: 'upstream busy' })
    expect(failureOfAnswer(502, '')).toEqual({ status: 502, type: 'http', message: 'HTTP 502 with no body' })
  })
})

describe('failureOfError', () => {
  it("reads an SDK error's status, its body's type and code, and its message", () => {
    const err = new InternalServerError(503, { message: 'Overloaded', type: 'server_error', code: null }, undefined, new Headers())
    expect(failureOfError(err)).toEqual({ status: 503, type: 'server_error', message: '503 Overloaded' })
  })

  it('names a lost connection by the code under it, with no status', () => {
    const cause = Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' })
    expect(failureOfError(Object.assign(new TypeError('fetch failed'), { cause }))).toEqual({
      status: null,
      type: 'UND_ERR_SOCKET',
      message: 'fetch failed: other side closed',
    })
    expect(failureOfError(new APIConnectionError({ message: 'Connection error.', cause }))).toMatchObject({ status: null, type: 'UND_ERR_SOCKET' })
  })

  it("names a timeout or an abort by the error's name, and anything thrown that is not an error by its text", () => {
    const timeout = Object.assign(new Error('Request timed out.'), { name: 'TimeoutError' })
    expect(failureOfError(timeout)).toEqual({ status: null, type: 'TimeoutError', message: 'Request timed out.' })
    expect(failureOfError('boom')).toEqual({ status: null, type: 'thrown', message: 'boom' })
  })
})

describe('watchAttempts', () => {
  const attempt = (status: number): FailedAttempt => ({ status, type: 'server_error', message: 'm', settledUsd: 1 })

  it('gathers the attempts noted inside it, across awaits and timers, and none noted outside it', async () => {
    noteFailedAttempt(attempt(500))
    const seen: FailedAttempt[] = []
    const other: FailedAttempt[] = []
    const value = await watchAttempts(seen, async () => {
      noteFailedAttempt(attempt(502))
      await new Promise(resolve => setTimeout(resolve, 1))
      noteFailedAttempt(attempt(503))
      return 'done'
    })
    await watchAttempts(other, async () => noteFailedAttempt(attempt(504)))
    expect(value).toBe('done')
    expect(seen.map(a => a.status)).toEqual([502, 503])
    expect(other.map(a => a.status)).toEqual([504])
  })
})
