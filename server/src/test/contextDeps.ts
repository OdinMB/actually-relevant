/**
 * Fake story context deps for the db tests of a run (`storyContextRuns`, `storyContextOnDemand`):
 * every step answered without a model or a web search. The answers are a map keyed by the step and
 * typed by its schema, so a step a run gains, or a field a step's schema gains, fails the type-check
 * here until it is answered (this file is type-checked, the test files are not).
 */
import { ZERO_USAGE } from '../lib/llmUsage.js'
import { promptText } from '../lib/promptCache.js'
import type { CardDraft, CardQuestionAnswer } from '../schemas/contextCards.js'
import type { FactCheck } from '../schemas/research.js'
import type { ContextExtraction, FigureCheck, RecordCheck, StructureAnswer, StructuredFact } from '../schemas/storyContext.js'
import type { ContextDeps, ContextStep } from '../services/storyContextPipeline.js'

/** What each step's call answers, by its schema; null where the fake answers with nothing. */
interface StepAnswers {
  structure: StructureAnswer
  question: CardQuestionAnswer
  extract: ContextExtraction | null
  'figure-check': FigureCheck
  'record-check': RecordCheck
  'fact-check': FactCheck
  draft: CardDraft | null
  'box-check': FactCheck
}
type Answerers = { [S in ContextStep]: (prompt: string) => StepAnswers[S] }

const fields: StructuredFact = {
  value: null,
  valueHigh: null,
  unit: '',
  approx: 'exact',
  provisional: false,
  counted: '',
  place: '',
  asOf: '',
  credited: '',
  creditedKind: 'none',
  validity: 'fixed',
}

/** The one research fact with a figure. */
const S0F1_FIGURE: Partial<StructuredFact> = { value: 2_880_000, unit: 'hectares', counted: 'area burned in Indonesia', asOf: '2026-11' }

/** The first capture of `pattern` in each of its matches in the prompt: the ids of its facts, items or figures. */
const captured = (prompt: string, pattern: RegExp) => [...prompt.matchAll(pattern)].map(m => m[1]!)

/** The card type a question or draft prompt is for (`<CARD name="…">`). */
const cardOf = (prompt: string) => /<CARD name="([^"]+)">/.exec(prompt)?.[1] ?? ''

/** Each card's question: the explainer names the fact without a figure, the comparison the figure; each with a search. */
const questions = (figure: string, other: string): Record<string, CardQuestionAnswer> => ({
  explainer: { ask: true, question: 'What is peat?', subject: 'peat', query: 'what is peat soil', factIds: [other] },
  comparison: {
    ask: true,
    question: 'How does the burned area compare with earlier years?',
    subject: 'area burned',
    query: 'fires record years',
    factIds: [figure],
  },
})

/** Each card's draft: the explainer a sentence citing the other fact, the comparison a sentence citing the figure beside `P1`. */
const drafts = (figure: string, other: string): Record<string, CardDraft> => ({
  explainer: {
    answered: true,
    heading: 'What peat is',
    teaser: 'Peat',
    place: 'section',
    sentences: [{ text: 'Peat is waterlogged soil.', factIds: [other] }],
  },
  comparison: {
    answered: true,
    heading: 'Twice the usual',
    teaser: 'Twice the usual area',
    place: 'P1',
    sentences: [{ text: 'It is twice the usual.', factIds: [figure] }],
    visual: { kind: 'none', measure: '', unit: '', points: [] },
  },
})

/** Every item of a fact or box check supported. */
const allSupported = (prompt: string): FactCheck => ({
  items: captured(prompt, /<ITEM number="(\d+)"/g).map(n => ({
    number: Number(n),
    supported: true,
    problem: '',
    key: false,
    copiedSentence: '',
    followsSource: '',
  })),
})

const answered = <T>(parsed: T | null, step: ContextStep) => ({
  parsed: parsed as never,
  outcome: parsed === null ? ('parse_failure' as const) : ('ok' as const),
  usage: ZERO_USAGE,
  costUsd: 0.002,
  model: `model-${step}`,
})

/**
 * Answers every step: research's facts structured (S0F1 with a figure), each card's question with a
 * search that finds nothing, every figure given by its source (the figure check, ADR-0080), every
 * credit and place stated, all supported, an explainer card citing S0F2 and a comparison card citing
 * the figure. `failDraft` answers the drafts with nothing; `draftError` fails them as a problem that
 * may pass (`transient`) or one that would not (`lasting`).
 */
export function fakeContextDeps(options: { failDraft?: boolean; draftError?: 'transient' | 'lasting' } = {}): ContextDeps {
  const answers: Answerers = {
    structure: prompt => ({ facts: captured(prompt, /<FACT id="([^"]+)"/g).map(id => ({ id, ...fields, ...(id === 'S0F1' ? S0F1_FIGURE : {}) })) }),
    question: prompt => questions('S0F1', 'S0F2')[cardOf(prompt)]!,
    // Never asked: a search finds nothing
    extract: () => null,
    'figure-check': prompt => ({ figures: captured(prompt, /<FIGURE id="([^"]+)"/g).map(id => ({ id, inSource: 'given' })) }),
    // Never asked: no structured fact carries a credit or a place
    'record-check': prompt => ({ facts: captured(prompt, /<FACT id="([^"]+)">/g).map(id => ({ id, credited: 'stated', place: 'stated' })) }),
    'fact-check': allSupported,
    draft: prompt => (options.failDraft ? null : drafts('S0F1', 'S0F2')[cardOf(prompt)]!),
    'box-check': allSupported,
  }
  return {
    async call(step, _schema, sent) {
      if (step === 'draft' && options.draftError)
        return { parsed: null, outcome: 'error', usage: ZERO_USAGE, costUsd: 0, model: 'model-draft', transient: options.draftError === 'transient' }
      return answered(answers[step](promptText(sent)), step)
    },
    search: async () => ({ results: [], credits: 0, cached: false }),
  }
}

/**
 * As `fakeContextDeps()`, but the questions and drafts cite the facts their prompts offer, whatever
 * their ids: the figure for the comparison, the other fact for the explainer. `steps` collects the
 * steps called.
 */
export function citingContextDeps(steps: string[] = []): ContextDeps {
  const base = fakeContextDeps()
  return {
    ...base,
    async call(step, schema, sent) {
      steps.push(step)
      if (step !== 'question' && step !== 'draft') return base.call(step, schema, sent)
      const prompt = promptText(sent)
      const facts = [...prompt.matchAll(/<FACT id="([^"]+)"[^>]*>([^<]*)<\/FACT>/g)].map(m => ({ id: m[1]!, text: m[2]! }))
      const figure = facts.find(f => f.text.includes('hectares'))?.id ?? ''
      const other = facts.find(f => f.id !== figure)?.id ?? ''
      const card = cardOf(prompt)
      return answered(step === 'question' ? questions(figure, other)[card]! : drafts(figure, other)[card]!, step)
    },
  }
}
