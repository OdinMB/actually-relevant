import { describe, expect, it } from 'vitest'
import { addressProblems, nameProblems } from './inputs.js'

describe('nameProblems', () => {
  it('takes a name with letters, digits, apostrophes, ampersands and accents', () => {
    for (const name of ['Climate Desk', "The People's Brief", 'AI & Society 2030', 'Ñandú noticias']) expect(nameProblems(name), name).toEqual([])
  })

  it('refuses what widget.js would put as markup into the pages that embed it, and line breaks of any kind', () => {
    for (const name of ['Desk <b>', 'A > B', 'Two\nlines', 'Tab\there', 'Line\u2028sep', 'Para\u2029sep', '  '])
      expect(nameProblems(name), name).not.toEqual([])
  })
})

describe('addressProblems', () => {
  const ok = { siteUrl: 'https://climatedesk.example', apiUrl: 'https://api.climatedesk.example' }

  it('takes an https site and API each on its own custom host', () => {
    expect(addressProblems(ok.siteUrl, ok.apiUrl)).toEqual([])
    expect(addressProblems('https://news.example.org', 'https://news-api.example.org')).toEqual([])
  })

  it('refuses a Render onrender.com address, which render.yaml cannot list as a custom domain', () => {
    expect(addressProblems('https://climatedesk.onrender.com', ok.apiUrl).join()).toMatch(/--site-url.*onrender\.com/)
    expect(addressProblems(ok.siteUrl, 'https://climatedesk-api.onrender.com').join()).toMatch(/--api-url.*onrender\.com/)
  })

  it('refuses an address with a path, a port, a query, credentials or without https', () => {
    for (const apiUrl of [
      'https://api.climatedesk.example/v1',
      'https://api.climatedesk.example:8443',
      'https://api.climatedesk.example?x=1',
      'http://api.climatedesk.example',
      'https://u:p@api.climatedesk.example',
    ])
      expect(addressProblems(ok.siteUrl, apiUrl).join(), apiUrl).toMatch(/--api-url/)
    for (const siteUrl of ['https://climatedesk.example/news', 'https://climatedesk.example:8080', 'http://climatedesk.example'])
      expect(addressProblems(siteUrl, ok.apiUrl).join(), siteUrl).toMatch(/--site-url/)
  })

  it("refuses an API on one of the site's own domains, the www name included", () => {
    expect(addressProblems(ok.siteUrl, ok.siteUrl).join()).toMatch(/--api-url.*site/)
    expect(addressProblems(ok.siteUrl, 'https://www.climatedesk.example').join()).toMatch(/--api-url.*site/)
  })

  it('refuses a host with characters a domain name does not have, and an address that is not one', () => {
    expect(addressProblems(ok.siteUrl, 'https://api.$1.example').join()).toMatch(/--api-url/)
    expect(addressProblems('climatedesk.example', ok.apiUrl).join()).toMatch(/--site-url/)
  })
})
