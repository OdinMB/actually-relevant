import { describe, it, expect } from 'vitest'
import { callingProgram } from './callingProgram.js'

describe('callingProgram', () => {
  it.each([
    ['python-requests/2.32.3', 'python-requests'],
    ['curl/8.5.0', 'curl'],
    ['node', 'node'],
    ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.1; +https://openai.com/gptbot)', 'GPTBot'],
    ['Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)', 'bingbot'],
    ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36', 'browser'],
    ['jane.doe@example.com', 'other'],
    ['{"x":1}', 'other'],
    ['a'.repeat(300), 'other'],
    ['', 'unnamed'],
    [undefined, 'unnamed'],
  ])('names %s as %s', (userAgent, name) => {
    expect(callingProgram(userAgent)).toBe(name)
  })
})
