/**
 * The Update note's lines, written by code from each fact's record (`.context/research-passes.md`,
 * "The later pass", step 6; the owner's approval of 2026-11-30): the value now, the earlier value,
 * who it is credited to and its date, each taken from what the fact's own sentence states. The model
 * only chooses which lines make the note (`buildNotePrompt`); it writes none of their words, so a note
 * never gives a date its sentence does not (a weekday's as-of), never credits the outlet where the
 * sentence credits a body, and never draws a comparison its facts do not make. Pure.
 */
import type { StructuredFields } from './researchPool.js'

/** A fact as a line reads it: its statement and sentence, its outlet, its record, and how code relates it to the others (`noteFacts`). */
export interface LineFact {
  ref: string
  statement: string
  /** Its supporting sentence, the source's words that state it. */
  support: string
  outlet: string
  /** Its structured record; null for a fact no pass structured (a legacy import's). */
  record: Pick<StructuredFields, 'value' | 'valueHigh' | 'unit' | 'approx' | 'counted' | 'asOf' | 'credited'> | null
  /** Found since the story was written: only such a fact opens a line. */
  fresh: boolean
  /** The contradicted facts it gives another value for, for the same moment. */
  corrects: string[]
  /** The facts it gives a later value of the same measure for. */
  newerThan: string[]
}

/** One line the model may choose for the note: its text, the facts it states, and the changed sections that rest on them. */
export interface NoteLine {
  id: string
  text: string
  factIds: string[]
  sections: string[]
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sept?', 'Oct', 'Nov', 'Dec']

/** A month as a sentence may spell it, capitalized: "August", "Aug", "Aug.", "Sept.". */
const monthWord = (m: number) => `(?:${MONTHS[m]}|${ABBR[m]}\\.?)(?![a-z])`

const statesYear = (text: string, y: string) => new RegExp(`(?<!\\d)${y}(?!\\d)`).test(text)
const statesMonth = (text: string, m: number) => new RegExp(`(?<![A-Za-z])${monthWord(m)}`).test(text)
const statesDay = (text: string, y: string, m: number, d: number) =>
  new RegExp(`(?<![A-Za-z])${monthWord(m)}\\s+0?${d}(?:st|nd|rd|th)?(?!\\d)`).test(text) ||
  new RegExp(`(?<!\\d)0?${d}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${monthWord(m)}`).test(text) ||
  text.includes(`${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`)

/**
 * The date a line may give a fact's value, from its as-of, only where its sentence states that day,
 * month or year in words of its own ("Aug. 16", "16 August", "in May 2026"): never one read from a
 * weekday, "today" or the source's publication. Null when the sentence does not state it, or when
 * what the value counts (`counted`) already does.
 */
export function sentenceDate(asOf: string | null, sentence: string, counted = ''): string | null {
  const parts = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(asOf ?? '')
  if (!parts) return null
  const [, y, mm, dd] = parts as unknown as [string, string, string | undefined, string | undefined]
  const year = statesYear(sentence, y) ? y : null
  if (mm === undefined) return year && !statesYear(counted, y) ? `in ${y}` : null
  const m = Number(mm) - 1
  if (statesMonth(counted, m)) return null
  if (dd !== undefined && statesDay(sentence, y, m, Number(dd))) return `as of ${MONTHS[m]} ${Number(dd)}${year ? `, ${y}` : ''}`
  if (dd === undefined && statesMonth(sentence, m)) return `in ${MONTHS[m]}${year ? ` ${y}` : ''}`
  return null
}

const CURRENCY: Record<string, string> = { USD: '$', US$: '$', EUR: '€', GBP: '£' }
const plain = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** A number as its sentence writes it: in millions or billions where the sentence uses the word, else in digits. */
function number(v: number, sentence: string): string {
  const a = Math.abs(v)
  if (a >= 1e9 && /\b(?:billion|bn)\b/i.test(sentence)) return `${plain(v / 1e9)} billion`
  if (a >= 1e6 && /\bmillion\b/i.test(sentence)) return `${plain(v / 1e6)} million`
  return plain(v)
}

const stems = (text: string) =>
  text
    .toLowerCase()
    .split(/[^\p{L}\p{N}%]+/u)
    .filter(Boolean)
    .map(w => w.replace(/s$/, ''))

/** The bound's words, from its sentence where it uses one of them, else a plain one that fits after "at". */
function bound(approx: string, sentence: string): string {
  const s = sentence.toLowerCase()
  if (approx === 'about') return 'about '
  if (approx === 'at_least') return /\b(?:more than|over|upwards of)\b/.test(s) ? 'more than ' : 'a minimum of '
  if (approx === 'under') return /\bup to\b/.test(s) ? 'up to ' : /\b(?:fewer|less) than\b/.test(s) ? 'fewer than ' : 'under '
  return ''
}

/** A figure with its bound and unit: "about 5,000 to 5,400 people", "$303 million", "20% of normal"; the unit left out where what it counts already names it. */
function amount(f: LineFact, counted: string): string {
  const r = f.record!
  const unit = r.unit.trim()
  const cur = CURRENCY[unit.toUpperCase()] ?? ''
  const one = (v: number) => `${cur}${number(v, f.support)}`
  let core = r.valueHigh !== null && r.valueHigh > r.value! ? `${one(r.value!)} to ${one(r.valueHigh)}` : one(r.value!)
  if (!cur && unit) {
    if (unit.startsWith('%')) core += unit
    else if (/^percent\b/i.test(unit)) core += `%${unit.slice('percent'.length)}`
    else {
      const counts = new Set(stems(counted))
      if (!stems(unit).every(w => counts.has(w))) core += ` ${unit}`
    }
  }
  return `${bound(r.approx, f.support)}${core}`
}

const ANY_MONTH = `(?:${MONTHS.map((_, m) => monthWord(m)).join('|')})`
const MONTH_BEFORE = new RegExp(`${ANY_MONTH}\\s+$`)
const MONTH_AFTER = new RegExp(`^(?:st|nd|rd|th)?\\s+(?:of\\s+)?${ANY_MONTH}`)

const SCALE: Record<string, number> = { million: 1e6, billion: 1e9, bn: 1e9 }

/** The figures a statement gives in digits, scaled by a "million" or "billion" after them: its numbers, less a year and a day of a month. */
function figuresIn(text: string): number[] {
  // A date in digits ("2026-10-01", "10/01/2026") gives no figure
  const statement = text.replace(/\b\d{4}-\d{1,2}(?:-\d{1,2})?\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b/g, ' ')
  const out: number[] = []
  for (const m of statement.matchAll(/\d[\d,]*(?:\.\d+)?/g)) {
    const token = m[0].replace(/[,.]$/, '')
    const year = /^(?:19|20)\d{2}$/.test(token)
    const after = statement.slice(m.index + m[0].length)
    const day = /^\d{1,2}$/.test(token) && (MONTH_BEFORE.test(statement.slice(0, m.index)) || MONTH_AFTER.test(after))
    if (year || day) continue
    const scale = /^\s*(million|billion|bn)\b/i.exec(after)?.[1]?.toLowerCase()
    out.push(Number(token.replace(/,/g, '')) * (scale ? SCALE[scale]! : 1))
  }
  return out
}

const near = (a: number, b: number) => Math.abs(a - b) <= Math.abs(b) * 0.005

/**
 * A fact a figure line can give whole: a value and what it counts, and a statement whose every number
 * in digits is that value (or the top of its range). A statement with another figure ("101 health
 * zones and a ratio of 48.7%"), or whose digits are not the record's value (the record took "three
 * million" where the statement's digits give "8.3 million" for another region), is written from its
 * statement, so the line never keeps the one figure the record took and drops what changed.
 */
const isFigure = (f: LineFact | undefined): f is LineFact => {
  const r = f?.record
  if (!r || r.value === null || r.counted.trim() === '') return false
  const values = [r.value, ...(r.valueHigh !== null ? [r.valueHigh] : [])]
  return figuresIn(f.statement).every(n => values.some(v => near(n, v)))
}

/** Whether two figures give different values, so a line can say what changed between them. */
const differs = (a: LineFact, b: LineFact) => !near(a.record!.value!, b.record!.value!) || (a.record!.valueHigh ?? null) !== (b.record!.valueHigh ?? null)
const creditOf = (f: LineFact) => f.record?.credited.trim() || f.outlet
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)
const withDate = (d: string | null) => (d ? ` ${d}` : '')

const FORECAST = /\bforecast(?:s|ed|ing)?\b/i
const NAMES_OUTLOOK = /\b(?:forecasts?|projected|projections?|predicted|expected|outlook|chance|probability|could|may|might|would|will)\b/i

/**
 * What a line says the value counts: the record's counted thing, with "the forecast of" before it
 * where the fact is a forecast its counted thing does not say it is ("Lake Powell's spring flow" of a
 * forecast flow), so a forecast is never written as a measured value.
 */
function countedText(f: LineFact): string {
  const counted = f.record!.counted.trim()
  return FORECAST.test(`${f.statement} ${f.support}`) && !NAMES_OUTLOOK.test(counted) ? `the forecast of ${counted}` : counted
}

/**
 * A figure, or a figure and the earlier one it follows (with its own date) or corrects. A correction
 * says that a report corrects the story's earlier figure ("Reporting from Bayline Press says the UN
 * put … at 75 million, correcting this story's earlier figure of 50 million"), since a line that has
 * the body report both values reads as the body revising itself. It never calls the report newer:
 * the fact check refused that where the evidence does not date it after the corrected one.
 */
function figureLine(f: LineFact, earlier: { fact: LineFact; correction: boolean } | null): string {
  const counted = f.record!.counted.trim()
  const what = countedText(f)
  const credit = creditOf(f)
  const value = `${what} at ${amount(f, counted)}${withDate(sentenceDate(f.record!.asOf, f.support, counted))}`
  const head = `${cap(credit)} put ${value}`
  if (!earlier) return `${head}.`
  const e = earlier.fact
  if (earlier.correction) {
    const own = credit.toLowerCase() === f.outlet.toLowerCase()
    return `Reporting from ${f.outlet} ${own ? 'puts' : `says ${credit.replace(/^The\b/, 'the')} put`} ${value}, correcting this story's earlier figure of ${amount(e, counted)}.`
  }
  const same = creditOf(e).toLowerCase() === credit.toLowerCase()
  const then = earlier.correction ? null : sentenceDate(e.record!.asOf, e.support, counted)
  const dated = !earlier.correction && then !== null && sentenceDate(f.record!.asOf, f.support, counted) !== null
  if (dated && same && e.record!.unit === f.record!.unit && e.record!.value !== f.record!.value) {
    return `${head}, ${f.record!.value! > e.record!.value! ? 'up' : 'down'} from ${amount(e, counted)} ${then}.`
  }
  return `${head}; ${same ? 'it' : creditOf(e)} had reported ${amount(e, counted)}${withDate(then)}.`
}

const DAY_IN_STATEMENT = new RegExp(
  `,?\\s*\\b(?:as of|on|by)\\s+(?:(\\d{4})-(\\d{2})-(\\d{2})|(${MONTHS.map((_, m) => monthWord(m)).join('|')})\\s+(\\d{1,2})(?:,\\s*(\\d{4}))?)`,
  'g',
)

const monthOf = (word: string) => MONTHS.findIndex((_, m) => new RegExp(`^${monthWord(m)}$`).test(word))

/** A statement with each day it gives that its sentence does not state taken out ("…, as of September 9, 2026"). */
function withoutUnstatedDays(statement: string, sentence: string): string {
  return statement.replace(
    DAY_IN_STATEMENT,
    (whole, y: string | undefined, mm: string | undefined, dd: string | undefined, word: string | undefined, d: string | undefined, wy: string | undefined) => {
      const m = word !== undefined ? monthOf(word) : Number(mm) - 1
      const day = Number(word !== undefined ? d : dd)
      return m >= 0 && statesDay(sentence, y ?? wy ?? '', m, day) ? whole : ''
    },
  )
}

/** A fact without a figure: its statement, a day its sentence lacks taken out, credited where it names nobody already (a fact with no record: as it stands). */
function statementLine(f: LineFact): string | null {
  const text = withoutUnstatedDays(f.statement, f.support)
    .trim()
    .replace(/[\s.;:,]+$/, '')
  if (text === '') return null
  const credit = f.record ? creditOf(f) : ''
  const named = credit !== '' && text.toLowerCase().includes(credit.toLowerCase().replace(/^the\s+/, ''))
  return `${cap(text)}${credit && !named ? `, according to ${credit}` : ''}.`
}

const QUOTATION_MARKS = /["“”„«»]/

/**
 * The lines a note may be made of: one for each fact found since, in order: a correction or a newer
 * value beside the earlier figure it relates to when both are figures, else its figure alone, else its
 * statement. A line with quotation marks is none. `sectionsOf` names the changed sections resting on a
 * fact.
 */
export function noteLines(facts: LineFact[], sectionsOf: (ref: string) => string[]): NoteLine[] {
  const byRef = new Map(facts.map(f => [f.ref, f]))
  const out: NoteLine[] = []
  for (const f of facts.filter(x => x.fresh)) {
    let text: string | null
    let factIds = [f.ref]
    // A correction whose record does not hold what changed (no earlier figure, or the same value) is written from its statement
    const corrected = isFigure(f) ? f.corrects.map(r => byRef.get(r)).find(e => isFigure(e) && differs(f, e)) : undefined
    if (isFigure(f) && (f.corrects.length === 0 || corrected)) {
      const older = corrected ? undefined : f.newerThan.map(r => byRef.get(r)).find(isFigure)
      const e = corrected ?? older
      text = figureLine(f, e ? { fact: e, correction: corrected !== undefined } : null)
      if (e) factIds = [f.ref, e.ref]
    } else text = statementLine(f)
    if (text === null || QUOTATION_MARKS.test(text)) continue
    out.push({ id: `L${out.length + 1}`, text, factIds, sections: [...new Set(factIds.flatMap(sectionsOf))] })
  }
  return out
}

const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length
const dashes = (text: string) => (text.match(/—/g) ?? []).length

/** The chosen lines in the model's order, each once, while they fit in `maxWords` and one em dash; `trimmed` when a chosen line did not fit. */
export function fitLines(lines: NoteLine[], chosen: string[], maxWords: number): { kept: NoteLine[]; trimmed: boolean } {
  const byId = new Map(lines.map(l => [l.id, l]))
  const kept: NoteLine[] = []
  let trimmed = false
  let words = 0
  let dash = 0
  for (const id of new Set(chosen)) {
    const line = byId.get(id)
    if (!line) continue
    const w = wordCount(line.text)
    const d = dashes(line.text)
    if (words + w > maxWords || dash + d > 1) {
      trimmed = true
      continue
    }
    kept.push(line)
    words += w
    dash += d
  }
  return { kept, trimmed }
}
