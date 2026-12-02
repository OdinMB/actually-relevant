import { describe, it, expect } from 'vitest'
import { isBasedOnLine, parseStoryHeading, storyHeading, storyHeadings, storyHeadlines, storyMetaLines, toWebMarkdown } from './newsletterContent.js'

const ID = '3f2b8c1e-0000-4000-8000-000000000001'

describe('storyMetaLines', () => {
  const base = { feedId: 'f1', publisher: 'Daily Maverick', sourceUrl: 'https://dm.example/a', storyUrl: 'https://s/stories/a' }

  it('writes the publisher line as before for a story in no ongoing story', () => {
    expect(storyMetaLines({ ...base, timelineUrl: null })).toEqual([
      '{feed:f1} Daily Maverick · [original article](https://dm.example/a) · [relevance analysis](https://s/stories/a)',
    ])
    expect(storyMetaLines({ ...base, feedId: null, storyUrl: null, timelineUrl: null })).toEqual(['Daily Maverick · [original article](https://dm.example/a)'])
  })

  it('follows the publisher line with the sources line of a story that has one', () => {
    expect(storyMetaLines({ ...base, timelineUrl: null, basedOn: 'Based on 5 sources: Daily Maverick, DW, BBC +2' })).toEqual([
      '{feed:f1} Daily Maverick · [original article](https://dm.example/a) · [relevance analysis](https://s/stories/a)',
      'Based on 5 sources: Daily Maverick, DW, BBC +2',
    ])
  })

  it('recognizes its sources line, not a sentence that happens to start alike', () => {
    expect(isBasedOnLine('Based on 5 sources: Daily Maverick, DW, BBC +2')).toBe(true)
    expect(isBasedOnLine('Based on what we know, prices rise.')).toBe(false)
  })

  it('ends the publisher line with the link to the timeline of the ongoing story it is in', () => {
    expect(storyMetaLines({ ...base, timelineUrl: 'https://s/ongoing/ebola' })).toEqual([
      '{feed:f1} Daily Maverick · [original article](https://dm.example/a) · [relevance analysis](https://s/stories/a) · [ongoing story timeline](https://s/ongoing/ebola)',
    ])
  })
})

describe('story headings', () => {
  it('a written heading parses back to its headline and story id', () => {
    const line = storyHeading('Cities cut smog', ID)
    expect(line.startsWith('## ')).toBe(true)
    expect(parseStoryHeading(line)).toEqual({ headline: 'Cities cut smog', storyId: ID })
  })

  it('an unmarked heading parses to its headline and no id', () => {
    expect(parseStoryHeading('## Cities cut smog ')).toEqual({ headline: 'Cities cut smog', storyId: null })
  })

  it('a heading edited by hand keeps its marker and its new text', () => {
    expect(parseStoryHeading(`## Smog falls in 40 cities {story:${ID}}`)).toEqual({ headline: 'Smog falls in 40 cities', storyId: ID })
  })

  it('storyHeadlines pairs each marked heading with its id and skips unmarked ones', () => {
    const content = [`## First {story:${ID}}`, 'meta', '', '## Unmarked', '', '## Second {story:other-id}', '# Section {planet-climate}'].join('\n')
    expect(storyHeadlines(content)).toEqual([
      { storyId: ID, headline: 'First' },
      { storyId: 'other-id', headline: 'Second' },
    ])
  })

  it('storyHeadings lists every story heading in order, marked or not, and skips one with no text', () => {
    const content = [
      `## First {story:${ID}}`,
      'meta',
      '',
      '## Unmarked',
      '',
      '## {story:empty}',
      '# Section {planet-climate}',
      '## Second {story:other-id}',
    ].join('\n')
    expect(storyHeadings(content)).toEqual([
      { headline: 'First', storyId: ID },
      { headline: 'Unmarked', storyId: null },
      { headline: 'Second', storyId: 'other-id' },
    ])
  })
})

describe('toWebMarkdown', () => {
  it('drops the relevance analysis link, which the linked story heading replaces', () => {
    const md = `## Title {story:${ID}}\n{feed:f} P · [original article](https://x) · [relevance analysis](https://s/stories/t) · [ongoing story timeline](https://s/ongoing/o)\n`
    expect(toWebMarkdown(md)).toBe('## Title\nP · [original article](https://x) · [ongoing story timeline](https://s/ongoing/o)\n')
  })

  it('keeps the timeline link, which is a link for readers, not a marker', () => {
    const md = `## Title {story:${ID}}\n{feed:f} P · [original article](https://x) · [ongoing story timeline](https://s/ongoing/o)\n`
    expect(toWebMarkdown(md)).toBe('## Title\nP · [original article](https://x) · [ongoing story timeline](https://s/ongoing/o)\n')
  })

  it("drops the email template's story, favicon and section-color markers", () => {
    const md = `# Human Development {human-development}\n\n## Title {story:${ID}}\n{feed:abc-123} Publisher · [original article](https://x)\n`
    expect(toWebMarkdown(md)).toBe('# Human Development\n\n## Title\nPublisher · [original article](https://x)\n')
  })
})
