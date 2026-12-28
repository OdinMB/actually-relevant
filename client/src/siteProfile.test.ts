import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SITE_PROFILE, exampleTopic, localeFor, mastodonHandle } from './siteProfile'

/** A file under client/public, which the build copies as it is: a fork edits these by hand (.context/site-profile.md). */
function publicFile(name: string): string {
  return readFileSync(resolve(__dirname, '../public', name), 'utf8')
}

describe('mastodonHandle', () => {
  it("turns a profile's address into the handle fediverse:creator takes", () => {
    expect(mastodonHandle('https://mastodon.social/@actuallyrelevant')).toBe('@actuallyrelevant@mastodon.social')
    expect(mastodonHandle('https://social.example/@civic/')).toBe('@civic@social.example')
  })
})

describe('localeFor', () => {
  it('formats in en-US for "en", as the site did before it had a language, and in the tag itself otherwise', () => {
    expect(localeFor(undefined)).toBe('en-US')
    expect(localeFor('en')).toBe('en-US')
    expect(localeFor('en-GB')).toBe('en-GB')
    expect(localeFor('es-CL')).toBe('es-CL')
  })
})

describe('the static files a fork edits by hand agree with the site profile', () => {
  it("robots.txt points at the profile's sitemap", () => {
    expect(publicFile('robots.txt')).toContain(`Sitemap: ${SITE_PROFILE.siteUrl}/sitemap.xml`)
  })

  it("site.webmanifest carries the profile's name", () => {
    const manifest = JSON.parse(publicFile('site.webmanifest')) as { name: string; short_name: string }
    expect(manifest.name).toBe(SITE_PROFILE.name)
  })

  it("widget.js calls the profile's API and links to its site under its name", () => {
    const widget = publicFile('widget.js')
    // The name as widget.js's single-quoted strings hold it: "The People's Brief" is 'The People\'s Brief'
    const name = SITE_PROFILE.name.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
    expect(widget).toContain(`var API_BASE = '${SITE_PROFILE.apiUrl}/api'`)
    expect(widget).toContain(`var SITE_URL = '${SITE_PROFILE.siteUrl}'`)
    expect(widget).toContain(`var AI_HEADER = 'AI-generated headlines from ${name}'`)
    expect(widget).toContain(`Powered by ${name}`)
    // The widget's accessible name when the embed sets no data-title
    expect(widget).toContain(`script.getAttribute('data-title') || '${name}'`)
  })
})

describe('exampleTopic', () => {
  it("takes the profile's topic at an index, counting round a shorter list", () => {
    const topics = SITE_PROFILE.topics
    expect(exampleTopic(0)).toBe(topics[0])
    expect(exampleTopic(topics.length)).toBe(topics[0])
    expect(exampleTopic(topics.length + 1)).toBe(topics[1 % topics.length])
  })
})
