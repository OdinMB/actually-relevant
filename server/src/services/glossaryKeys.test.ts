import { describe, expect, it } from 'vitest'
import {
  aliasMatchers,
  coveredByEntry,
  dueTerms,
  keptSentences,
  matchesText,
  placementCandidates,
  planMerge,
  reachesThreshold,
  retires,
  termKey,
  timelineFor,
  uniqueSlug,
} from './glossaryKeys.js'

const day = (d: string) => new Date(`${d}T12:00:00Z`)

describe('termKey', () => {
  it('folds case, diacritics, quotes, punctuation and a leading article', () => {
    expect(termKey('El Niño')).toBe('el nino')
    expect(termKey('The Strait of Hormuz')).toBe('strait of hormuz')
    expect(termKey('  NATO’s  Article 5 ')).toBe("nato's article 5")
    expect(termKey('Bundibugyo virus (BDBV)')).toBe('bundibugyo virus bdbv')
  })

  it('takes a plural last word to its singular, but never a short word or one in -ss, -us or -is', () => {
    expect(termKey('autonomous weapons')).toBe(termKey('Autonomous weapon'))
    expect(termKey('rare earths')).toBe('rare earth')
    expect(termKey('AIDS')).toBe('aids')
    expect(termKey('Houthis')).toBe('houthis')
    expect(termKey('stress')).toBe('stress')
    expect(termKey('virus')).toBe('virus')
  })
})

describe('matchesText', () => {
  const m = (...names: string[]) => aliasMatchers(names)

  it('finds a name and its plural as a whole word, ignoring case and diacritics', () => {
    expect(matchesText(m('El Niño'), 'Forecasters expect an el nino this winter')).toBe(true)
    expect(matchesText(m('AI agent'), 'Companies deploy AI agents at work')).toBe(true)
    expect(matchesText(m('agent'), 'An agentic system')).toBe(false)
  })

  it('reads a short all-caps abbreviation case-sensitively', () => {
    expect(matchesText(m('AMR'), 'Rising AMR threatens surgery')).toBe(true)
    expect(matchesText(m('AMR'), 'They amr the field')).toBe(false)
    expect(matchesText(m('RSF'), 'RSF fighters entered the town')).toBe(true)
  })

  it('ignores names of one letter', () => {
    expect(matchesText(m('A'), 'A story')).toBe(false)
  })
})

describe('reachesThreshold', () => {
  it('needs the count within one window of the given days', () => {
    expect(reachesThreshold([day('2026-01-01'), day('2026-02-01'), day('2026-03-20')], 3, 90)).toBe(true)
    expect(reachesThreshold([day('2026-01-01'), day('2026-03-01'), day('2026-05-01')], 3, 90)).toBe(false)
    expect(reachesThreshold([day('2026-05-01'), day('2026-01-01'), day('2026-07-01'), day('2026-07-02'), day('2026-07-03')], 3, 90)).toBe(true)
    expect(reachesThreshold([day('2026-01-01'), day('2026-01-02')], 3, 90)).toBe(false)
  })
})

describe('planMerge', () => {
  const existing = [
    { id: 't1', headword: 'Strait of Hormuz' },
    { id: 't2', headword: 'El Niño' },
  ]

  it('attaches a key to the existing term the call named, by headword key', () => {
    const plan = planMerge(['hormuz strait'], [{ term: 'hormuz strait', headword: 'strait of hormuz', household: false }], existing)
    expect(plan).toEqual({ attach: [{ key: 'hormuz strait', termId: 't1' }], create: [] })
  })

  it('creates one term for the new keys that share a headword, household when most of them say so', () => {
    const plan = planMerge(
      ['autonomous weapon', 'lethal autonomous weapon', 'world health organization'],
      [
        { term: 'autonomous weapon', headword: 'Autonomous weapons', household: false },
        { term: 'lethal autonomous weapon', headword: 'autonomous weapons', household: false },
        { term: 'world health organization', headword: 'World Health Organization', household: true },
      ],
      existing,
    )
    expect(plan.attach).toEqual([])
    expect(plan.create).toEqual([
      { headword: 'Autonomous weapons', household: false, keys: ['autonomous weapon', 'lethal autonomous weapon'] },
      { headword: 'World Health Organization', household: true, keys: ['world health organization'] },
    ])
  })

  it('makes a key the call left out a term of its own, and ignores terms it was not given', () => {
    const plan = planMerge(['marine heatwave'], [{ term: 'something else', headword: 'Something', household: false }], existing)
    expect(plan.create).toEqual([{ headword: 'marine heatwave', household: false, keys: ['marine heatwave'] }])
  })

  it('keeps the headword itself as a key of a new term', () => {
    const plan = planMerge(['amr'], [{ term: 'AMR', headword: 'Antimicrobial resistance', household: false }], [])
    expect(plan.create).toEqual([{ headword: 'Antimicrobial resistance', household: false, keys: ['amr', 'antimicrobial resistance'] }])
  })
})

describe('dueTerms', () => {
  it('takes the terms past the threshold with no entry and not household, most stories first', () => {
    const terms = [
      { id: 'a', household: false, hasEntry: false, dates: [day('2026-01-01'), day('2026-01-02'), day('2026-01-03')] },
      { id: 'b', household: false, hasEntry: false, dates: [day('2026-01-01'), day('2026-01-02'), day('2026-01-03'), day('2026-01-04')] },
      { id: 'c', household: true, hasEntry: false, dates: [day('2026-01-01'), day('2026-01-02'), day('2026-01-03')] },
      { id: 'd', household: false, hasEntry: true, dates: [day('2026-01-01'), day('2026-01-02'), day('2026-01-03')] },
      { id: 'e', household: false, hasEntry: false, dates: [day('2026-01-01'), day('2026-01-02')] },
    ]
    expect(dueTerms(terms, { min: 3, windowDays: 90 }).map(t => t.id)).toEqual(['b', 'a'])
  })
})

describe('keptSentences', () => {
  it('keeps the sentences with no problem, in order', () => {
    const sentences = [
      { text: 'One.', factIds: ['S1F1'] },
      { text: 'Two.', factIds: ['S1F2'] },
      { text: 'Three.', factIds: ['S2F1'] },
    ]
    expect(keptSentences(sentences, [{ index: 1, problem: 'fails the fact check' }])).toEqual([sentences[0], sentences[2]])
  })

  it('drops a sentence that cites nothing or a fact that does not exist', () => {
    const known = new Set(['S1F1'])
    const sentences = [
      { text: 'Cites nothing.', factIds: [] },
      { text: 'Cites a ghost.', factIds: ['S9F9'] },
      { text: 'Fine.', factIds: ['S1F1'] },
    ]
    expect(keptSentences(sentences, [], known)).toEqual([sentences[2]])
  })
})

describe('retires', () => {
  it('retires an entry judged often that rarely helps', () => {
    expect(retires({ helps: 1, judged: 12 }, { minJudged: 12, helpsShare: 0.2 })).toBe(true)
    expect(retires({ helps: 3, judged: 12 }, { minJudged: 12, helpsShare: 0.2 })).toBe(false)
    expect(retires({ helps: 0, judged: 11 }, { minJudged: 12, helpsShare: 0.2 })).toBe(false)
  })
})

describe('timelineFor', () => {
  it('links the ongoing story holding the most of the stories it helps, from the minimum up, the newest on a tie', () => {
    const rows = [
      { slug: 'iran-war', title: 'Iran war', stories: 5, lastEntryAt: day('2026-11-01') },
      { slug: 'hormuz', title: 'Hormuz', stories: 7, lastEntryAt: day('2026-10-01') },
      { slug: 'other', title: 'Other', stories: 7, lastEntryAt: day('2026-11-02') },
    ]
    expect(timelineFor(rows, 3)).toEqual({ slug: 'other', title: 'Other' })
    expect(timelineFor([{ slug: 'x', title: 'X', stories: 2, lastEntryAt: day('2026-11-01') }], 3)).toBeNull()
  })
})

describe('placementCandidates', () => {
  const entry = (id: string, termId: string, names: string[], createdAt = day('2026-10-01')) => ({ id, termId, createdAt, matchers: aliasMatchers(names) })
  const entries = [
    entry('e1', 't1', ['COP31', 'UN climate summit']),
    entry('e2', 't2', ['El Niño']),
    entry('e3', 't3', ['Strait of Hormuz'], day('2026-11-10')),
  ]
  const terms = new Map([
    ['cop31', 't1'],
    ['hormuz', 't3'],
  ])
  const story = {
    text: 'Ships avoid the Strait of Hormuz while El Nino dries crops.',
    keys: [] as string[],
    placedAt: null as Date | null,
    judged: new Set<string>(),
  }

  it('finds entries by text, and by the story named terms where the text never spells them', () => {
    expect(placementCandidates(story, entries, terms)).toEqual([
      { entryId: 'e2', via: 'text' },
      { entryId: 'e3', via: 'text' },
    ])
    expect(placementCandidates({ ...story, text: 'Delegates met in Antalya.', keys: ['cop31'] }, entries, terms)).toEqual([{ entryId: 'e1', via: 'named' }])
  })

  it('leaves out entries already judged for the story and those written before it was last looked at', () => {
    expect(placementCandidates({ ...story, judged: new Set(['e2']) }, entries, terms)).toEqual([{ entryId: 'e3', via: 'text' }])
    expect(placementCandidates({ ...story, placedAt: day('2026-11-01') }, entries, terms)).toEqual([{ entryId: 'e3', via: 'text' }])
  })
})

describe('uniqueSlug', () => {
  it('slugs the headword, numbering it when taken', () => {
    expect(uniqueSlug('El Niño', new Set())).toBe('el-nino')
    expect(uniqueSlug('El Niño', new Set(['el-nino', 'el-nino-2']))).toBe('el-nino-3')
  })
})

describe('coveredByEntry', () => {
  it('matches a subject with the same key as a name, or one naming the entry', () => {
    expect(coveredByEntry('the Autonomous weapons', ['autonomous weapon'])).toBe(true)
    expect(coveredByEntry('Bundibugyo virus outbreaks', ['Ebola', 'Bundibugyo virus'])).toBe(true)
    expect(coveredByEntry('What AMR means', ['antimicrobial resistance', 'AMR'])).toBe(true)
  })

  it('leaves a subject the entry does not name', () => {
    expect(coveredByEntry('NATO Articles 4 and 5', ['NATO Article 5'])).toBe(false)
    expect(coveredByEntry('Indonesia’s 2015 fire season', ['peat'])).toBe(false)
  })
})
