import { describe, it, expect } from 'vitest'
import { fitLines, noteLines, sentenceDate, type LineFact, type NoteLine } from './researchPassNoteLines.js'

const record = (over: Partial<NonNullable<LineFact['record']>> = {}): NonNullable<LineFact['record']> => ({
  value: 4665,
  valueHigh: null,
  unit: 'cases',
  approx: 'exact',
  counted: 'Ebola cases in eastern Congo',
  asOf: '2026-08-16',
  credited: 'the government',
  ...over,
})

const fact = (over: Partial<LineFact> = {}): LineFact => ({
  ref: 'S5F1',
  statement: 'The government reported 4,665 Ebola cases in eastern Congo as of August 16.',
  support: 'The government confirmed 4,665 cases by Aug. 16, officials said.',
  outlet: 'Northfield Courier',
  record: record(),
  fresh: true,
  corrects: [],
  newerThan: [],
  ...over,
})

const lines = (facts: LineFact[], sections: Record<string, string[]> = {}) => noteLines(facts, ref => sections[ref] ?? [])
const texts = (ls: NoteLine[]) => ls.map(l => l.text)

describe('sentenceDate', () => {
  it('gives a day only when the sentence names it, in any of its spellings', () => {
    expect(sentenceDate('2026-08-16', 'confirmed 4,665 cases by Aug. 16, officials said')).toBe('as of August 16')
    expect(sentenceDate('2026-08-16', 'as of 16 August 2026, the count stood at 4,665')).toBe('as of August 16, 2026')
    expect(sentenceDate('2026-09-04', 'by Sept 4, it had risen')).toBe('as of September 4')
  })

  it('gives no date where the sentence says only a weekday, today or nothing', () => {
    expect(sentenceDate('2026-08-04', 'The latest government update confirms 3,802 cases as of Tuesday.')).toBeNull()
    expect(sentenceDate('2026-08-04', 'Officials counted 3,802 cases today.')).toBeNull()
    expect(sentenceDate(null, 'On August 4, officials counted 3,802 cases.')).toBeNull()
  })

  it('reads a month or a year at the precision the as-of gives, and never a month by a lowercase word', () => {
    expect(sentenceDate('2026-05', 'Prices may rise in May 2026.')).toBe('in May 2026')
    expect(sentenceDate('2026-05', 'Prices may rise.')).toBeNull()
    expect(sentenceDate('2015', 'Fires burned 2.6 million hectares in 2015.')).toBe('in 2015')
  })

  it('gives none that the thing counted already dates', () => {
    expect(sentenceDate('2015', 'Fires burned 2.6 million hectares in 2015.', 'area burned in 2015')).toBeNull()
  })
})

describe('noteLines', () => {
  it('credits a figure to the body its sentence credits, never the outlet, dated only from the sentence', () => {
    expect(texts(lines([fact()]))).toEqual(['The government put Ebola cases in eastern Congo at 4,665 as of August 16.'])
  })

  it('credits the outlet when the sentence credits nobody', () => {
    const f = fact({ record: record({ credited: '' }), support: 'There were 4,665 cases on Tuesday.' })
    expect(texts(lines([f]))).toEqual(['Northfield Courier put Ebola cases in eastern Congo at 4,665.'])
  })

  const nabiChit = (value: number, over: Partial<LineFact> = {}): LineFact =>
    fact({
      ref: 'S1F2',
      fresh: false,
      outlet: 'Dawn',
      statement: `Lebanon's Health Ministry said ${value} people were killed in Nabi Chit.`,
      record: record({ value, unit: 'deaths', counted: 'deaths in Nabi Chit', asOf: '2026-03-08', credited: "Lebanon's Health Ministry" }),
      support: `Lebanon's Health Ministry said ${value} people were killed in Nabi Chit on March 8.`,
      ...over,
    })

  it("writes a correction as newer reporting correcting the story's earlier figure, never as the body revising itself", () => {
    const now = nabiChit(62, { ref: 'S6F1', fresh: true, outlet: 'Bayline Press', corrects: ['S1F2'] })
    const out = lines([now, nabiChit(41)], { S6F1: ['Story paragraph 1'] })
    expect(out).toEqual([
      {
        id: 'L1',
        text: "Newer reporting from Bayline Press says Lebanon's Health Ministry put deaths in Nabi Chit at 62 as of March 8, correcting this story's earlier figure of 41.",
        factIds: ['S6F1', 'S1F2'],
        sections: ['Story paragraph 1'],
      },
    ])
    // Credited to no body, the outlet's own figure
    const own = nabiChit(62, { ref: 'S6F1', fresh: true, outlet: 'Bayline Press', corrects: ['S1F2'], record: { ...now.record!, credited: '' } })
    expect(texts(lines([own, nabiChit(41)]))).toEqual([
      "Newer reporting from Bayline Press puts deaths in Nabi Chit at 62 as of March 8, correcting this story's earlier figure of 41.",
    ])
  })

  it('writes a correction from its statement when its record does not hold what changed: the same value, or no earlier figure', () => {
    // The record took the case count, which did not change; the age did
    const was = fact({
      ref: 'S2F1',
      fresh: false,
      statement: 'Bulu reported one confirmed case, a 23-year-old man.',
      record: record({ value: 1, unit: 'case', counted: 'confirmed cases in Bulu', asOf: null, credited: '' }),
    })
    const same = fact({
      ref: 'S9F1',
      corrects: ['S2F1'],
      outlet: 'Bayline Press',
      statement: 'Bulu reported one confirmed case, a 35-year-old man.',
      record: record({ value: 1, unit: 'case', counted: 'confirmed cases in Bulu', asOf: null, credited: '' }),
    })
    // The earlier statement had no record figure
    const bare = fact({
      ref: 'S3F1',
      fresh: false,
      statement: 'Attacks began about 10 days earlier.',
      record: record({ value: null, counted: '', credited: '' }),
    })
    const days = fact({
      ref: 'S8F1',
      corrects: ['S3F1'],
      outlet: 'Bayline Press',
      statement: 'Attacks began about 15 days earlier.',
      record: record({ value: 15, unit: 'days', counted: 'days since attacks began', approx: 'about', asOf: null, credited: '' }),
    })
    expect(texts(lines([same, was, days, bare]))).toEqual([
      'Bulu reported one confirmed case, a 35-year-old man, according to Bayline Press.',
      'Attacks began about 15 days earlier, according to Bayline Press.',
    ])
  })

  it('writes a figure line only when every number its statement gives in digits is the value the record took', () => {
    // The record took the unchanged three million; the statement's digits are the eastern 8.3 million
    const other = fact({
      statement: 'Anticipatory funding reached over three million people in southern Africa and 8.3 million in eastern Africa.',
      record: record({ value: 3_000_000, unit: 'people', counted: 'people reached in southern Africa', approx: 'at_least', asOf: null, credited: '' }),
    })
    const millions = fact({
      ref: 'S5F2',
      statement: 'The UN said El Niño could push 75 million people into hunger.',
      support: 'El Niño could push 75 million people into acute hunger, the UN said.',
      record: record({ value: 75_000_000, unit: 'people', counted: 'people El Niño could push into hunger', asOf: null, credited: 'the UN' }),
    })
    expect(texts(lines([other, millions]))).toEqual([
      'Anticipatory funding reached over three million people in southern Africa and 8.3 million in eastern Africa, according to Northfield Courier.',
      'The UN put people El Niño could push into hunger at 75 million.',
    ])
  })

  it('reads a date in digits as no figure', () => {
    const dated = fact({
      statement: 'Floods displaced 6,000 people as of 2026-10-01.',
      record: record({ value: 6000, unit: 'people', counted: 'people displaced by the floods', asOf: null, credited: '' }),
    })
    expect(texts(lines([dated]))).toEqual(['Northfield Courier put people displaced by the floods at 6,000.'])
  })

  it('names a forecast its counted thing leaves out', () => {
    const f = fact({
      statement: 'Forecasts indicate Lake Powell may receive only 20% of its normal spring flow.',
      support: 'Forecasts show it may only receive 20% of its normal spring water flow.',
      record: record({ value: 20, unit: '%', counted: "Lake Powell's spring flow as a share of normal", asOf: null, credited: '' }),
    })
    expect(texts(lines([f]))).toEqual(["Northfield Courier put the forecast of Lake Powell's spring flow as a share of normal at 20%."])
  })

  it('writes a newer value as a change between two dated moments from the same body', () => {
    const old = fact({
      ref: 'S1F1',
      fresh: false,
      statement: 'The government reported 3,802 Ebola cases in eastern Congo.',
      record: record({ value: 3802, asOf: '2026-08-04' }),
      support: 'The government counted 3,802 cases on August 4.',
    })
    const now = fact({ newerThan: ['S1F1'] })
    expect(texts(lines([now, old]))).toEqual(['The government put Ebola cases in eastern Congo at 4,665 as of August 16, up from 3,802 as of August 4.'])
  })

  it('leaves the earlier date out of a newer value its sentence does not date, and names another body', () => {
    const old = fact({
      ref: 'S1F1',
      fresh: false,
      outlet: 'Africanews',
      statement: 'There were 3,802 Ebola cases in eastern Congo.',
      record: record({ value: 3802, asOf: '2026-08-04', credited: '' }),
      support: 'The update confirms 3,802 cases as of Tuesday.',
    })
    const now = fact({ newerThan: ['S1F1'] })
    expect(texts(lines([now, old]))).toEqual(['The government put Ebola cases in eastern Congo at 4,665 as of August 16; Africanews had reported 3,802.'])
  })

  it('formats money, shares, ranges, qualifiers and the sentence’s own millions', () => {
    const money = fact({
      statement: 'The WFP raised its appeal for southern Africa to $303 million.',
      record: record({ value: 303_000_000, unit: 'USD', counted: "WFP's appeal for southern Africa", asOf: null, credited: 'the WFP' }),
      support: 'The WFP raised its appeal to $303 million.',
    })
    const share = fact({
      ref: 'S5F2',
      statement: 'Lake Powell may get 20% of its normal spring inflow.',
      record: record({ value: 20, unit: '% of normal', counted: 'Lake Powell spring inflow forecast', asOf: null, credited: '' }),
    })
    const range = fact({
      ref: 'S5F3',
      statement: 'About 5,000 to 5,400 people died.',
      record: record({ value: 5000, valueHigh: 5400, unit: 'people', counted: 'deaths', approx: 'about', asOf: null, credited: '' }),
    })
    const tons = fact({
      ref: 'S5F4',
      statement: 'The rice output loss could reach 1.05 million metric tons.',
      record: record({
        value: 1_050_000,
        unit: 'metric tons',
        counted: 'rice output loss',
        approx: 'at_least',
        asOf: null,
        credited: 'the Department of Agriculture',
      }),
      support: 'The loss could reach 1.05 million metric tons.',
    })
    expect(texts(lines([money, share, range, tons]))).toEqual([
      "The WFP put WFP's appeal for southern Africa at $303 million.",
      'Northfield Courier put Lake Powell spring inflow forecast at 20% of normal.',
      'Northfield Courier put deaths at about 5,000 to 5,400 people.',
      'The Department of Agriculture put rice output loss at a minimum of 1.05 million metric tons.',
    ])
  })

  it('takes a bound’s wording from its sentence where it has one', () => {
    const over = fact({
      statement: 'More than 1,000 people have been killed in Lebanon.',
      record: record({ approx: 'at_least', value: 1000, unit: 'people', counted: 'people killed in Lebanon', asOf: null }),
      support: 'More than 1,000 people have been killed.',
    })
    const upTo = fact({
      ref: 'S5F2',
      statement: 'Up to 500 homes were damaged.',
      record: record({ approx: 'under', value: 500, unit: 'homes', counted: 'homes damaged', asOf: null }),
      support: 'Up to 500 homes were damaged.',
    })
    expect(texts(lines([over, upTo]))).toEqual([
      'The government put people killed in Lebanon at more than 1,000.',
      'The government put homes damaged at up to 500.',
    ])
  })

  it('writes a fact without a figure from its statement, a date its sentence lacks taken out, its credit added', () => {
    const f = fact({
      record: record({ value: null, unit: '', counted: '', asOf: '2026-09-09', credited: '' }),
      statement: 'Israel expanded southern operations, as of September 9, 2026.',
      support: 'Israel expanded its operations in the south on Tuesday.',
    })
    expect(texts(lines([f]))).toEqual(['Israel expanded southern operations, according to Northfield Courier.'])
  })

  it('writes a fact whose statement gives more than one figure from its statement, so the line never keeps the one the record took and drops the rest', () => {
    const f = fact({
      record: record({ value: 48.7, unit: '%', counted: 'crude case fatality ratio', asOf: null, credited: 'WHO' }),
      statement: 'WHO reported 101 affected health zones and a crude case fatality ratio of 48.7% on November 3, 2026.',
      support: 'As of 3 November, 101 health zones were affected, with a crude case fatality ratio of 48.7%.',
    })
    // Dates and years are no figures: one figure besides them still makes a figure line
    const dated = fact({ ref: 'S5F2', statement: 'The government reported 4,665 Ebola cases in eastern Congo as of August 16, 2026.' })
    expect(texts(lines([f, dated]))).toEqual([
      'WHO reported 101 affected health zones and a crude case fatality ratio of 48.7% on November 3, 2026.',
      'The government put Ebola cases in eastern Congo at 4,665 as of August 16.',
    ])
  })

  it('keeps a statement’s credit as it stands, and adds none to a fact with no record', () => {
    const credited = fact({
      record: record({ value: null, counted: '', credited: 'the UN' }),
      statement: 'The UN warned that fossil fuels intensify the heat crisis.',
    })
    const bare = fact({ ref: 'S5F2', record: null, statement: 'Talks resumed in Geneva' })
    expect(texts(lines([credited, bare]))).toEqual(['The UN warned that fossil fuels intensify the heat crisis.', 'Talks resumed in Geneva.'])
  })

  it('writes lines for the facts found since only, numbered in order, and none with quotation marks', () => {
    const old = fact({ ref: 'S1F1', fresh: false })
    const quoted = fact({ ref: 'S5F2', record: null, statement: 'He called it "a disaster".' })
    const out = lines([old, quoted, fact({ ref: 'S5F3' })])
    expect(out.map(l => [l.id, l.factIds])).toEqual([['L1', ['S5F3']]])
  })
})

describe('fitLines', () => {
  const line = (id: string, words: number, extra = ''): NoteLine => ({
    id,
    text: `${Array(words).fill('word').join(' ')}${extra}.`,
    factIds: [id],
    sections: [],
  })

  it('takes the chosen lines in their order while they fit in the word limit and one em dash', () => {
    const all = [line('L1', 30), line('L2', 25), line('L3', 10), line('L4', 3, ' — a — b')]
    expect(fitLines(all, ['L3', 'L1', 'L9', 'L3', 'L2', 'L4'], 60)).toEqual({ kept: [all[2], all[0]], trimmed: true })
    expect(fitLines(all, ['L1'], 60)).toEqual({ kept: [all[0]], trimmed: false })
  })
})
