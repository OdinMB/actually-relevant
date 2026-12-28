import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SITE_PROFILE, type SiteProfile } from '../siteProfile'
import { fillSiteHtml, withoutAnalyticsScript } from './siteHtml'

const indexHtml = readFileSync(resolve(__dirname, '../../index.html'), 'utf8')
const fork = JSON.parse(readFileSync(resolve(__dirname, '../../../shared/fixtures/fork-site-profile.json'), 'utf8')) as SiteProfile

describe('fillSiteHtml', () => {
  it("fills every site placeholder in index.html from this site's profile", () => {
    const html = fillSiteHtml(indexHtml, SITE_PROFILE)
    expect(html).not.toMatch(/__(SITE_NAME|DEFAULT_TITLE|SITE_URL|FEDIVERSE_CREATOR)__/)
    expect(html).toContain(`<meta data-rh="true" property="og:url" content="${SITE_PROFILE.siteUrl}/" />`)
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
