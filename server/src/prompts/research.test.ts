import { createHash } from 'node:crypto'
import { describe, it, expect } from 'vitest'
import { isEnglish, SITE_LANGUAGE } from '../lib/siteLanguage.js'
import type { PoolFact } from '../services/researchChecks.js'
import {
  ARTICLE_COPYING_RULES,
  COPYING_RULES,
  buildDerivePrompt,
  buildExtractionPromptParts,
  buildFactCheckPrompt,
  buildRepairPrompt,
  buildRequeryPrompt,
  buildWritePrompt,
  LATEST_STATE,
  type CheckedItem,
  type PoolSourceBrief,
  type RepairInput,
  type WriteInput,
} from './research.js'

const source = (id: string, date: string | null): PoolSourceBrief => ({
  id,
  outlet: 'Dawn',
  kind: 'news-report',
  country: 'Pakistan',
  date,
  relation: 'same-development',
  facts: [{ id: `${id}F1`, statement: 'The import ban was announced.', supportingSentence: 'The import ban was announced.', measures: '' }],
  voices: [],
})

const sources = [source('S0', '2026-11-10T06:00:00.000Z'), source('S1', 'Thu, 12 Nov 2026 08:00:00 GMT'), source('S2', null)]

const write: WriteInput = {
  article: {
    title: 'Pakistan bans imports',
    content: 'The import ban was announced.',
    publisher: 'Dawn',
    url: 'https://dawn.com/ban',
    guidelines: { factors: 'f', antifactors: 'a', ratings: 'r' },
    emotionTag: null,
  },
  articleDate: '2026-11-10',
  oldBefore: '2026-10-27',
  sources,
  earlier: [],
}

const repair: RepairInput = {
  sources,
  earlier: [],
  story: [{ label: 'Title', text: 'Pakistan bans imports' }],
  repairs: [{ label: 'Title', text: 'Pakistan bans imports', factIds: null, problems: ['fails the fact check: no fact states it'] }],
}

/** The text of one XML block of a prompt: its tags on lines of their own, not a mention such as the GOAL's. */
const block = (prompt: string, name: string) => new RegExp(`\\n<${name}>\\n([\\s\\S]*?)\\n</${name}>`).exec(prompt)?.[1] ?? ''

/** The date each SOURCE of a prompt's <FACTS> carries, in order. */
const sourceDates = (prompt: string) => [...prompt.matchAll(/<SOURCE id="S\d+"[^>]* date="([^"]*)"/g)].map(m => m[1])

describe('the newest information leads', () => {
  it("shows the write and repair prompts each source's publication day, as search and feeds give it, so the writer can tell which report is newest", () => {
    expect(sourceDates(buildWritePrompt(write))).toEqual(['2026-11-10', '2026-11-12', 'unknown'])
    expect(sourceDates(buildRepairPrompt(repair))).toEqual(['2026-11-10', '2026-11-12', 'unknown'])
  })

  it('gives the write and repair prompts the same rule, and the derive prompt its headline part', () => {
    expect(buildWritePrompt(write)).toContain(LATEST_STATE)
    expect(buildRepairPrompt(repair)).toContain(LATEST_STATE)
    expect(LATEST_STATE).toMatch(/latest state/)
    expect(buildDerivePrompt({ titleLabel: 'Trade', paragraphs: ['The plan was dropped.'] })).toMatch(/latest state/)
  })
})

describe("the extraction is shown its source's publication day", () => {
  const extraction = (date: string | null) =>
    buildExtractionPromptParts({
      story: { title: 'Pakistan bans imports', summary: 'Pakistan banned panel imports.' },
      source: { outlet: 'Dawn', url: 'https://dawn.com/ban', date, title: 'Ban', text: 'The import ban was announced on Wednesday.' },
      maxFacts: 8,
    })

  it('with its weekday, so a weekday in the source is read as a day and not counted, and as unknown without a date', () => {
    expect(extraction('2026-11-12').data).toContain('<DATE>2026-11-12 (Thursday)</DATE>')
    expect(extraction(null).data).toContain('<DATE>unknown</DATE>')
  })
})

describe("the extraction's facts cap is the call's own value", () => {
  const extraction = (maxFacts: number) =>
    buildExtractionPromptParts({
      story: { title: 'Pakistan bans imports', summary: 'Pakistan banned panel imports.' },
      source: { outlet: 'Dawn', url: 'https://dawn.com/ban', date: null, title: 'Ban', text: 'The import ban was announced on Wednesday.' },
      maxFacts,
    })

  it('given in a closing <REQUEST> after the source, so the stable part stays one for every source', () => {
    const [few, more] = [extraction(8), extraction(12)]
    expect(more.stable).toBe(few.stable)
    expect(block(few.data, 'REQUEST')).toMatch(/\b8\b/)
    expect(block(more.data, 'REQUEST')).toMatch(/\b12\b/)
    expect(more.data.indexOf('\n<REQUEST>\n')).toBeGreaterThan(more.data.indexOf('</SOURCE>'))
    expect(more.data.trimEnd().endsWith('</REQUEST>')).toBe(true)
  })
})

describe('the second search query, written when the first found no usable report', () => {
  const requery = () =>
    buildRequeryPrompt({
      story: { title: 'Zimbabwe court delays challenge to president’s extended term', summary: 'The Constitutional Court delayed hearings to November 18.' },
      article: { title: 'The Legal Path to Autocracy', publisher: 'IPS', language: 'en' },
      tried: ['Mnangagwa signs Zimbabwe amendment delaying election until 2030'],
      date: '2026-11-16',
    })

  it("is written from our story's development and the queries tried, and never from the article's text", () => {
    const p = requery()
    expect(block(p, 'STORY')).toContain('The Constitutional Court delayed hearings')
    expect(block(p, 'TRIED')).toContain('<QUERY>Mnangagwa signs Zimbabwe amendment delaying election until 2030</QUERY>')
    expect(p).not.toContain('<TEXT>')
  })

  it("asks for exactly one query in a closing <REQUEST> with the story's date, and no value above it", () => {
    const p = requery()
    expect(block(p, 'REQUEST')).toBe('Date: 2026-11-16\nQueries: exactly one')
    expect(p.trimEnd().endsWith('</REQUEST>')).toBe(true)
    expect(p.slice(0, p.indexOf('\n<STORY>\n'))).not.toContain('2026-11-16')
  })
})

describe('contradicted narrows', () => {
  it('counts only sources that disagree at the same time with no later report settling it, and sends a later reversal to the latest state', () => {
    const rule = block(buildWritePrompt(write), 'CONTRADICTED')
    expect(rule).toMatch(/at the same time/)
    expect(rule).toMatch(/no later report settles/)
    expect(rule).toContain('<LATEST_STATE>')
  })
})

describe('old news narrows', () => {
  it('is old only with no new development since the cutoff, and a fresh development about an old event leads the story', () => {
    const prompt = buildWritePrompt(write)
    const rule = block(prompt, 'OLD_NEWS')
    // The cutoff is the call's own value: the rule names it, the closing request gives it
    expect(rule).not.toContain(write.oldBefore)
    expect(rule).toContain('the old-news date <REQUEST> gives')
    expect(block(prompt, 'REQUEST')).toContain(`Old-news date: ${write.oldBefore}`)
    expect(rule).toMatch(/no fact reports a new development/)
    expect(rule).toMatch(/written around that development/)
    expect(prompt).toMatch(/Every field is about one development: [^\n]*<OLD_NEWS>/)
  })
})

describe('the fact check shows each fact once', () => {
  const f = (id: string, statement = `Fact ${id}.`): PoolFact => ({ id, statement, supportingSentence: `Sentence of ${id}.`, measures: '' })
  const pool = [f('S1F1'), f('S1F2'), f('S2F1')]
  const items: CheckedItem[] = [
    { label: 'Story paragraph 1', text: 'One.', facts: [f('S1F1'), f('S1F2')], numbersNotFound: [] },
    { label: 'Story paragraph 2', text: 'Two.', facts: [f('S2F1'), f('S1F1')], numbersNotFound: [] },
    { label: 'Title', text: 'Head', facts: 'pool', numbersNotFound: [] },
  ]
  const evidenceIds = (prompt: string) =>
    [...prompt.matchAll(/<ITEM number="\d+" label="([^"]+)">[\s\S]*?(?:<EVIDENCE>([^<]*)<\/EVIDENCE>|(<AGAINST_POOL\/>))?\n<\/ITEM>/g)].map(m => [
      m[1],
      m[3] ? 'pool' : (m[2] ?? ''),
    ])

  it('in one FACTS block, each item listing its evidence by id in the order it had', () => {
    const prompt = buildFactCheckPrompt(items, [], pool)
    for (const fact of pool) expect(prompt.split(`<FACT id="${fact.id}">`)).toHaveLength(2)
    expect(prompt).not.toContain('<CITED_FACTS>')
    expect(prompt).not.toContain('<POOL>')
    expect(evidenceIds(prompt)).toEqual([
      ['Story paragraph 1', 'S1F1, S1F2'],
      ['Story paragraph 2', 'S2F1, S1F1'],
      ['Title', 'pool'],
    ])
  })

  describe("the article's copying rules, apart from the shared check", () => {
    const lines = [{ id: 'S1T', sourceId: 'S1', role: 'title' as const, text: 'Title' }]

    // An English profile's text: another language names its own in the key-quote rule (outputLanguage.test.ts)
    it.runIf(isEnglish(SITE_LANGUAGE))('leaves the shared check byte for byte as it was, so its cached answers stay valid', () => {
      const text = buildFactCheckPrompt([], lines, [])
      expect(createHash('sha256').update(text).digest('hex')).toBe('9e54a5c2e33626e8ad4d76bf739001bad4a7517c6e48b654cec24ac19fbcbfb8')
    })

    it('gives the article its own copying rules, and nothing else differs', () => {
      const shared = buildFactCheckPrompt(items, lines, pool)
      const article = buildFactCheckPrompt(items, lines, pool, { article: true })
      expect(article).toContain(ARTICLE_COPYING_RULES)
      expect(shared).toContain(COPYING_RULES)
      expect(article.replace(ARTICLE_COPYING_RULES, '')).toBe(shared.replace(COPYING_RULES, ''))
    })

    it("frees the article's lists of figures and their scope words, keeping every shared rule", () => {
      expect(ARTICLE_COPYING_RULES.startsWith(COPYING_RULES)).toBe(true)
      expect(ARTICLE_COPYING_RULES).toContain('A list of a source')
      expect(COPYING_RULES).not.toContain('A list of a source')
    })
  })

  it('refuses two different facts under one id (`factsOfItems`)', () => {
    expect(() =>
      buildFactCheckPrompt([items[0]!, { label: 'Story paragraph 2', text: 'Two.', facts: [f('S1F1', 'Other.')], numbersNotFound: [] }], [], pool),
    ).toThrow(/share the id S1F1/)
  })
})
