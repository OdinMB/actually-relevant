import { describe, it, expect } from 'vitest'
import { crawlerOf } from './crawlers.js'

describe('crawlerOf', () => {
  it.each([
    ['Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'googlebot', 'search'],
    [
      'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm) Chrome/116.0 Safari/537.36',
      'bingbot',
      'search',
    ],
    [
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
      'applebot',
      'search',
    ],
    ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'facebook', 'preview'],
    ['LinkedInBot/1.0 (compatible; Mozilla/5.0; Apache-HttpClient +http://www.linkedin.com)', 'linkedin', 'preview'],
    ['Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', 'slack', 'preview'],
    ['http.rb/5.1.1 (Mastodon/4.3.0; +https://mastodon.social/)', 'mastodon', 'preview'],
    ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)', 'openai', 'crawler'],
    ['Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)', 'anthropic', 'crawler'],
    [
      'Mozilla/5.0 (Linux; Android 5.0) AppleWebKit/537.36 (KHTML, like Gecko) Mobile Safari/537.36 (compatible; Bytespider; spider-feedback@bytedance.com)',
      'bytedance',
      'crawler',
    ],
    ['meta-externalagent/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)', 'meta', 'crawler'],
    ['Mozilla/5.0 (compatible; AhrefsBot/7.0; +http://ahrefs.com/robot/)', 'ahrefs', 'crawler'],
    ['CCBot/2.0 (https://commoncrawl.org/faq/)', 'commoncrawl', 'crawler'],
  ])('reads %s as %s (%s)', (userAgent, family, kind) => {
    expect(crawlerOf(userAgent)).toEqual({ family, kind })
  })

  it('reads an unlisted self-declared crawler as "other", never by its own name', () => {
    expect(crawlerOf('Mozilla/5.0 (compatible; SomeNewBot/0.3; +https://example.com/bot)')).toEqual({ family: 'other', kind: 'crawler' })
    expect(crawlerOf('my-site-crawler/1.0')).toEqual({ family: 'other', kind: 'crawler' })
    expect(crawlerOf('ExampleSpider')).toEqual({ family: 'other', kind: 'crawler' })
  })

  it.each([
    ['a desktop browser', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'],
    [
      'a phone browser',
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    ],
    ['a Cubot phone', 'Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36'],
    ["the client build's prerender", 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/131.0.0.0 Safari/537.36'],
    ['an HTTP library', 'python-requests/2.32.3'],
    ['curl', 'curl/8.5.0'],
  ])('is null for %s', (_name, userAgent) => {
    expect(crawlerOf(userAgent)).toBeNull()
  })

  it('is null without a user agent', () => {
    expect(crawlerOf(undefined)).toBeNull()
    expect(crawlerOf('')).toBeNull()
  })
})
