import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SITE_LANGUAGE, SITE_PROFILE, type SiteProfile } from '../siteProfile'
import { fillSiteHtml, withoutAnalyticsScript } from './siteHtml'
import { escapeRegExp } from '../test/regex'
import { isUpstreamProfile } from '../test/upstreamProfile'

const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
const fork = JSON.parse(readFileSync(resolve(__dirname, '../../../shared/fixtures/fork-site-profile.json'), 'utf8')) as SiteProfile

describe('fillSiteHtml', () => {
  it("fills every site placeholder in index.html from this site's profile", () => {
    const html = fillSiteHtml(indexHtml, SITE_PROFILE)
    expect(html).not.toMatch(/__(SITE_NAME|SITE_LANGUAGE|DEFAULT_TITLE|SITE_URL|FEDIVERSE_CREATOR)__/)
    expect(html).toContain(`<meta data-rh="true" property="og:url" content="${SITE_PROFILE.siteUrl}/" />`)
  })

  // Pins this site's head lines, so it runs only with this site's profile (test/upstreamProfile.ts)
  it.runIf(isUpstreamProfile())("writes this site's head lines exactly as index.html had them before the profile", () => {
    const lines = fillSiteHtml(indexHtml, SITE_PROFILE)
      .split('\n')
      .map(line => line.trim())
    expect(lines).toEqual(
      expect.arrayContaining([
        '<meta name="author" content="Actually Relevant" />',
        '<meta name="fediverse:creator" content="@actuallyrelevant@mastodon.social" />',
        '<title>Actually Relevant - News That Matters to Humanity</title>',
        '<meta data-rh="true" property="og:site_name" content="Actually Relevant" />',
        '<meta data-rh="true" property="og:title" content="Actually Relevant - News That Matters to Humanity" />',
        '<meta data-rh="true" property="og:url" content="https://actuallyrelevant.news/" />',
        '<meta data-rh="true" property="og:image" content="https://actuallyrelevant.news/images/og-image.png" />',
        '<meta data-rh="true" name="twitter:image" content="https://actuallyrelevant.news/images/og-image.png" />',
      ]),
    )
  })

  it("declares the profile's language on <html>, English when it names none, as index.html did before", () => {
    // The profile's own: "en" on this site
    expect(fillSiteHtml(indexHtml, SITE_PROFILE)).toMatch(new RegExp(`^<!doctype html>\\n<html lang="${escapeRegExp(SITE_LANGUAGE)}">\\n`, 'i'))
    expect(fillSiteHtml(indexHtml, fork)).toContain('<html lang="en">')
    expect(fillSiteHtml(indexHtml, { ...fork, language: 'es-CL' })).toContain('<html lang="es-CL">')
  })

  it('escapes profile values for HTML', () => {
    const html = fillSiteHtml(indexHtml, { ...fork, name: 'Signal & "Noise" <Local>' })
    expect(html).toContain('<meta name="author" content="Signal &amp; &quot;Noise&quot; &lt;Local&gt;" />')
    expect(html).not.toContain('"Noise"')
  })

  it("gives a fork's head tags the fork's name, address and Mastodon byline", () => {
    const html = fillSiteHtml(indexHtml, fork)
    expect(html).toContain('<title>Civic Signal - Local News That Matters</title>')
    expect(html).toContain('<meta name="fediverse:creator" content="@civicsignal@social.example" />')
    expect(html).not.toMatch(/actually ?relevant/i)
  })

  it('drops the analytics script and its comment for the demo, and nothing else', () => {
    const html = withoutAnalyticsScript(indexHtml)
    expect(html).not.toContain('simpleanalytics')
    expect(html).not.toContain('privacy-first analytics')
    expect(html).toContain('<script type="module" src="/src/main.tsx"></script>\n  </body>')
    expect(html.split('\n').length).toBe(indexHtml.split('\n').length - 5)
  })

  it('leaves the Mastodon byline and its comment out when the profile has no Mastodon profile', () => {
    const html = fillSiteHtml(indexHtml, { ...fork, social: { ...fork.social, mastodon: null } })
    expect(html).not.toContain('fediverse:creator')
    expect(html).not.toContain('Mastodon author byline')
    expect(html).toContain('<meta name="author" content="Civic Signal" />')
  })
})
