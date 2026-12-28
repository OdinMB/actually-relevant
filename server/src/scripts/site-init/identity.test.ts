import { describe, expect, it } from 'vitest'
import { crawlerToken, podcastFeedGuid, serviceName, serviceSlug, siteDomains, uuidV5 } from './identity.js'

describe('crawlerToken', () => {
  it("joins the name's words, each capitalized, into a robots.txt product token", () => {
    expect(crawlerToken('Actually Relevant')).toBe('ActuallyRelevant')
    expect(crawlerToken('Climate Desk')).toBe('ClimateDesk')
    expect(crawlerToken('AI & Society 2030')).toBe('AISociety2030')
    expect(crawlerToken('Ñandú noticias')).toBe('NanduNoticias')
  })

  it('gives null when the name has no letter or digit a token can carry', () => {
    expect(crawlerToken('новости')).toBeNull()
    expect(crawlerToken(' & ')).toBeNull()
  })
})

describe('serviceSlug', () => {
  it('lowercases the name into hyphenated words', () => {
    expect(serviceSlug('Climate Desk')).toBe('climate-desk')
    expect(serviceSlug('  AI & Society! ')).toBe('ai-society')
    expect(serviceSlug('Ñandú')).toBe('nandu')
  })

  it('gives null when nothing is left', () => {
    expect(serviceSlug('новости')).toBeNull()
  })
})

describe('serviceName', () => {
  it("takes the name's slug, else the site host's first label other than www", () => {
    expect(serviceName('Climate Desk', 'https://www.climatedesk.example')).toBe('climate-desk')
    expect(serviceName('новости', 'https://www.noticias.example')).toBe('noticias')
    expect(serviceName('новости', 'https://noticias.example')).toBe('noticias')
  })
})

describe('siteDomains', () => {
  it('lists an apex domain with its www name, and any other host alone', () => {
    expect(siteDomains('https://actuallyrelevant.news')).toEqual(['actuallyrelevant.news', 'www.actuallyrelevant.news'])
    expect(siteDomains('https://news.example.org')).toEqual(['news.example.org'])
    expect(siteDomains('https://www.example.org')).toEqual(['www.example.org'])
  })
})

describe('uuidV5 and podcastFeedGuid', () => {
  it('computes the RFC 4122 name-based UUID', () => {
    // The DNS namespace's example from Python's uuid module: uuid5(NAMESPACE_DNS, 'python.org')
    expect(uuidV5('6ba7b810-9dad-11d1-80b4-00c04fd430c8', 'python.org')).toBe('886313e1-3b8a-5372-9b90-0c9aee199e5d')
  })

  it("makes this site's two feed GUIDs from its address, as a fork's are made", () => {
    expect(podcastFeedGuid('https://actuallyrelevant.news', 'podcast.xml')).toBe('097a5224-a76e-5f98-98e0-151f653772ae')
    expect(podcastFeedGuid('https://actuallyrelevant.news', 'podcast-uplifting.xml')).toBe('d9c75d86-b104-5e90-9439-fec127edf1c0')
  })
})
