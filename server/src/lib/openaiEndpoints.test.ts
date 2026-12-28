import { describe, it, expect } from 'vitest'
import { isPrivateHost, parseBaseUrl, resolveOpenAiEndpoints } from './openaiEndpoints.js'

/** The message parseBaseUrl throws for `value`, or '' when it takes it. */
function refusal(value: string, varName = 'OPENAI_BASE_URL'): string {
  try {
    parseBaseUrl(value, varName)
    return ''
  } catch (err) {
    return (err as Error).message
  }
}

/** A made-up key, put into URLs by code so that no fixture reads as a real credential. */
const FAKE_KEY = 'not-a-real-key-42'

describe('parseBaseUrl', () => {
  it("is unset when the variable is unset or blank: OpenAI's own API", () => {
    expect(parseBaseUrl(undefined, 'OPENAI_BASE_URL')).toBeUndefined()
    expect(parseBaseUrl('', 'OPENAI_BASE_URL')).toBeUndefined()
    expect(parseBaseUrl('  ', 'OPENAI_BASE_URL')).toBeUndefined()
  })

  it("takes what the libraries took before: OpenAI's own address, with or without a trailing slash, as the SDK's default", () => {
    for (const value of ['https://api.openai.com/v1', 'https://api.openai.com/v1/', ' https://api.openai.com/v1// ']) {
      expect(parseBaseUrl(value, 'OPENAI_BASE_URL')).toBe('https://api.openai.com/v1')
    }
  })

  it('takes https anywhere, trimmed', () => {
    expect(parseBaseUrl(' https://openrouter.ai/api/v1 ', 'X')).toBe('https://openrouter.ai/api/v1')
  })

  it.each([
    'http://localhost:11434/v1',
    'http://127.0.0.1:8000/v1',
    'http://[::1]:8000/v1',
    'http://10.0.0.5/v1',
    'http://172.16.0.1/v1',
    'http://172.31.255.1/v1',
    'http://192.168.1.20:1234/v1',
    'http://gpu-box.local/v1',
    'http://host.docker.internal:11434/v1',
    'http://ollama:11434/v1',
  ])('takes plain http to a private host: %s', value => {
    expect(parseBaseUrl(value, 'X')).toBe(value)
  })

  it.each(['http://openrouter.ai/api/v1', 'http://api.openai.com/v1', 'http://172.32.0.1/v1', 'http://8.8.8.8/v1', 'http://[2001:db8::1]/v1'])(
    'refuses plain http to a public host, naming the host: %s',
    value => {
      const message = refusal(value)
      expect(message).toMatch(/OPENAI_BASE_URL.*plain http/)
      expect(message).toContain(new URL(value).host)
    },
  )

  it.each(['localhost:11434/v1', 'openrouter.ai/api/v1', 'ftp://example.org/v1', 'not a url', '/v1'])('refuses %j at startup, naming the variable', value => {
    expect(refusal(value, 'OPENAI_EMBEDDINGS_BASE_URL')).toMatch(/OPENAI_EMBEDDINGS_BASE_URL/)
  })

  it('refuses a URL carrying credentials without showing them, whatever its scheme', () => {
    for (const userInfo of [`user:${FAKE_KEY}`, FAKE_KEY]) {
      for (const scheme of ['https', 'http', 'ftp']) {
        const message = refusal(`${scheme}://${userInfo}@example.org/v1`)
        expect(message).toMatch(/OPENAI_BASE_URL carries a user name or password/)
        expect(message).not.toContain(FAKE_KEY)
      }
    }
  })

  it('never shows a value it cannot parse', () => {
    const message = refusal(`sk-${FAKE_KEY}`)
    expect(message).toMatch(/OPENAI_BASE_URL is not an absolute URL/)
    expect(message).not.toContain(FAKE_KEY)
  })
})

describe('isPrivateHost', () => {
  it('counts no public name or address as private', () => {
    for (const host of ['openrouter.ai', 'api.openai.com', 'localhost.example.org', '11.0.0.1', '172.15.0.1', '192.169.0.1', '[fd00::1]']) {
      expect(isPrivateHost(host), host).toBe(false)
    }
  })
})

describe('resolveOpenAiEndpoints', () => {
  it('leaves chat and embeddings on OpenAI, flex offered, when nothing is set', () => {
    expect(resolveOpenAiEndpoints({})).toEqual({ chatBaseUrl: undefined, chatAtOpenAi: true, embeddingBaseUrl: undefined })
  })

  it("counts OpenAI's own address, named, as OpenAI: flex is still offered", () => {
    for (const name of ['OPENAI_BASE_URL', 'OPENAI_API_BASE'] as const) {
      expect(resolveOpenAiEndpoints({ [name]: 'https://api.openai.com/v1/' })).toEqual({
        chatBaseUrl: 'https://api.openai.com/v1',
        chatAtOpenAi: true,
        embeddingBaseUrl: 'https://api.openai.com/v1',
      })
    }
  })

  it('offers no flex at another provider, and sends embeddings there too unless they have their own server', () => {
    expect(resolveOpenAiEndpoints({ OPENAI_BASE_URL: 'http://localhost:11434/v1' })).toEqual({
      chatBaseUrl: 'http://localhost:11434/v1',
      chatAtOpenAi: false,
      embeddingBaseUrl: 'http://localhost:11434/v1',
    })
  })

  it('reads OPENAI_API_BASE, as LangChain does, only while OPENAI_BASE_URL is unset, and holds it to the same rules', () => {
    expect(resolveOpenAiEndpoints({ OPENAI_API_BASE: 'https://openrouter.ai/api/v1' }).chatBaseUrl).toBe('https://openrouter.ai/api/v1')
    expect(resolveOpenAiEndpoints({ OPENAI_BASE_URL: 'http://localhost:11434/v1', OPENAI_API_BASE: 'https://openrouter.ai/api/v1' }).chatBaseUrl).toBe(
      'http://localhost:11434/v1',
    )
    expect(resolveOpenAiEndpoints({ OPENAI_BASE_URL: ' ', OPENAI_API_BASE: 'https://openrouter.ai/api/v1' }).chatBaseUrl).toBe('https://openrouter.ai/api/v1')
    expect(() => resolveOpenAiEndpoints({ OPENAI_API_BASE: 'http://openrouter.ai/api/v1' })).toThrow(/OPENAI_API_BASE/)
  })

  it("refuses embeddings on another host than the chat models' without a key of their own, naming both hosts", () => {
    const cases = [
      { OPENAI_EMBEDDINGS_BASE_URL: 'http://localhost:8000/v1' },
      { OPENAI_BASE_URL: 'https://openrouter.ai/api/v1', OPENAI_EMBEDDINGS_BASE_URL: 'https://api.openai.com/v1' },
      { OPENAI_API_BASE: 'https://openrouter.ai/api/v1', OPENAI_EMBEDDINGS_BASE_URL: 'https://api.openai.com/v1', OPENAI_EMBEDDINGS_API_KEY: ' ' },
    ]
    for (const env of cases) {
      expect(() => resolveOpenAiEndpoints(env)).toThrow(/OPENAI_EMBEDDINGS_API_KEY/)
    }
    expect(() => resolveOpenAiEndpoints(cases[1]!)).toThrow(/api\.openai\.com.*openrouter\.ai/)
  })

  it('takes embeddings elsewhere with a key of their own, or on the same host as the chat models', () => {
    expect(resolveOpenAiEndpoints({ OPENAI_EMBEDDINGS_BASE_URL: 'http://localhost:8000/v1', OPENAI_EMBEDDINGS_API_KEY: 'local' })).toEqual({
      chatBaseUrl: undefined,
      chatAtOpenAi: true,
      embeddingBaseUrl: 'http://localhost:8000/v1',
    })
    expect(
      resolveOpenAiEndpoints({ OPENAI_BASE_URL: 'http://localhost:11434/v1', OPENAI_EMBEDDINGS_BASE_URL: 'http://localhost:8000/v1' }).embeddingBaseUrl,
    ).toBe('http://localhost:8000/v1')
    expect(resolveOpenAiEndpoints({ OPENAI_EMBEDDINGS_BASE_URL: 'https://api.openai.com/v1' }).embeddingBaseUrl).toBe('https://api.openai.com/v1')
  })
})
