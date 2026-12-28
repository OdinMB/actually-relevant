import { describe, expect, it } from 'vitest'
import { rewriteRobotsTxt, rewriteRoutesJson, rewriteWebmanifest, rewriteWidgetJs } from './handEdits.js'

const routes = (lines: string[]) => ['{', '  "$comment": "x",', '  "routes": [', ...lines, '  ]', '}', ''].join('\n')
const pathsOf = (text: string) => (JSON.parse(text) as { routes: { path: string }[] }).routes.map(r => r.path)

describe('rewriteRoutesJson', () => {
  it("puts one topic page per slug where the old topic pages were, in the first one's shape, and keeps every other line", () => {
    const before = routes([
      '    { "path": "/", "priority": 1.0, "changefreq": "daily" },',
      '    { "path": "/issues", "priority": 0.8, "changefreq": "monthly" },',
      '    { "path": "/issues/old-a", "priority": 0.8, "changefreq": "weekly" },',
      '    { "path": "/issues/old-b", "priority": 0.8, "changefreq": "weekly" },',
      '    { "path": "/about", "priority": 0.7, "changefreq": "monthly" }',
    ])
    const after = rewriteRoutesJson(before, ['new-a', 'new-b', 'new-c'])
    expect(after).toBe(
      routes([
        '    { "path": "/", "priority": 1.0, "changefreq": "daily" },',
        '    { "path": "/issues", "priority": 0.8, "changefreq": "monthly" },',
        '    { "path": "/issues/new-a", "priority": 0.8, "changefreq": "weekly" },',
        '    { "path": "/issues/new-b", "priority": 0.8, "changefreq": "weekly" },',
        '    { "path": "/issues/new-c", "priority": 0.8, "changefreq": "weekly" },',
        '    { "path": "/about", "priority": 0.7, "changefreq": "monthly" }',
      ]),
    )
  })

  it('adds topic pages after /issues when there are none, and ends the list without a trailing comma', () => {
    const before = routes([
      '    { "path": "/", "priority": 1.0, "changefreq": "daily" },',
      '    { "path": "/issues", "priority": 0.8, "changefreq": "monthly" }',
    ])
    const after = rewriteRoutesJson(before, ['a', 'b'])
    expect(pathsOf(after)).toEqual(['/', '/issues', '/issues/a', '/issues/b'])
  })

  it('is unchanged when the topic pages already match', () => {
    const before = routes([
      '    { "path": "/issues", "priority": 0.8, "changefreq": "monthly" },',
      '    { "path": "/issues/a", "priority": 0.8, "changefreq": "weekly" }',
    ])
    expect(rewriteRoutesJson(before, ['a'])).toBe(before)
  })

  it('throws when there is neither a topic page nor /issues to place them after', () => {
    expect(() => rewriteRoutesJson(routes(['    { "path": "/" }']), ['a'])).toThrow(/routes\.json/)
  })
})

describe('rewriteRobotsTxt', () => {
  it('points the sitemap line at the new site, and adds one when there is none', () => {
    expect(rewriteRobotsTxt('User-agent: *\nAllow: /\n\nSitemap: https://old.example/sitemap.xml\n', 'https://new.example')).toBe(
      'User-agent: *\nAllow: /\n\nSitemap: https://new.example/sitemap.xml\n',
    )
    expect(rewriteRobotsTxt('User-agent: *\nAllow: /\n', 'https://new.example')).toBe('User-agent: *\nAllow: /\n\nSitemap: https://new.example/sitemap.xml\n')
  })

  it('reads the field name in any case, and keeps one sitemap line where there were several', () => {
    expect(rewriteRobotsTxt('sitemap: https://old.example/a.xml\nAllow: /\nSITEMAP: https://old.example/b.xml\n', 'https://new.example')).toBe(
      'Sitemap: https://new.example/sitemap.xml\nAllow: /\n',
    )
  })
})

describe('rewriteWebmanifest', () => {
  it('sets name and short_name and keeps the rest as it was', () => {
    const before = '{\n  "name": "Old",\n  "short_name": "Old",\n  "icons": [\n    { "src": "/a.png", "sizes": "1x1" }\n  ],\n  "display": "standalone"\n}\n'
    const after = rewriteWebmanifest(before, 'Climate "Desk"')
    expect(after).toBe(before.replace('"name": "Old"', '"name": "Climate \\"Desk\\""').replace('"short_name": "Old"', '"short_name": "Climate \\"Desk\\""'))
    expect(JSON.parse(after)).toMatchObject({ name: 'Climate "Desk"', short_name: 'Climate "Desk"' })
  })

  it('throws when a field is not on its own line', () => {
    expect(() => rewriteWebmanifest('{ "name": "Old" }', 'New')).toThrow(/site\.webmanifest/)
  })
})

describe('rewriteWidgetJs', () => {
  const widget = [
    "    title: script.getAttribute('data-title') || 'Old Site',",
    "  var API_BASE = 'https://api.old.example/api'",
    "  var SITE_URL = 'https://old.example'",
    "  var AI_HEADER = 'AI-generated headlines from Old Site'",
    `      html += '<div class="ar-footer"><a href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">Powered by Old Site</a></div>'`,
  ].join('\n')

  it('replaces the addresses and the name in each of the five places, escaped for a JS string', () => {
    const after = rewriteWidgetJs(widget, { name: "Bob's Desk", siteUrl: 'https://new.example', apiUrl: 'https://api.new.example' })
    expect(after).toBe(
      [
        "    title: script.getAttribute('data-title') || 'Bob\\'s Desk',",
        "  var API_BASE = 'https://api.new.example/api'",
        "  var SITE_URL = 'https://new.example'",
        "  var AI_HEADER = 'AI-generated headlines from Bob\\'s Desk'",
        `      html += '<div class="ar-footer"><a href="' + SITE_URL + '" target="_blank" rel="noopener noreferrer">Powered by Bob\\'s Desk</a></div>'`,
      ].join('\n'),
    )
  })

  it('throws, naming the place, when one is not found exactly once', () => {
    expect(() =>
      rewriteWidgetJs(widget.replace('var SITE_URL', 'var SITE'), { name: 'N', siteUrl: 'https://n.example', apiUrl: 'https://api.n.example' }),
    ).toThrow(/widget\.js.*SITE_URL/)
  })
})
