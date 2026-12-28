/**
 * The prompts the site language wraps (`prompts/outputLanguage.ts`), pinned under this site's English
 * profile: the step versions as literals and the research prompts as snapshots, both recorded at
 * 3ce7fc2, the commit before the profile had a language. With "en" each prompt is the text it was,
 * byte for byte; a change here changes what the models are asked and the versions stored beside
 * their output, which needs `eval:recalibrate` (`.context/model-eval.md`) and new pins.
 * They are this site's prompts, so they run only under its profile (`isUpstreamProfile()`).
 */
import { describe, expect, it } from 'vitest'
import { promptText } from '../lib/promptCache.js'
import { CONTEXT_PROMPT_VERSIONS } from '../services/storyContextPipeline.js'
import { isUpstreamProfile } from '../test/upstreamProfile.js'
import { BACKGROUND_PROMPT_VERSION } from './background.js'
import { GLOSSARY_PROMPT_VERSIONS } from './glossary.js'
import { OVERVIEW_PROMPT_VERSIONS } from './overviews.js'
import { buildDerivePrompt, buildFactCheckPrompt, buildLeadPrompt, buildRepairPromptParts, buildWritePromptParts } from './research.js'
import { PASS_PROMPT_VERSIONS } from './researchPass.js'

const fact = { id: 'S1F1', statement: 'A statement.', supportingSentence: 'A sentence.', measures: '' }
const source = { id: 'S1', outlet: 'Outlet', kind: 'news', country: 'unknown', date: '2026-12-01', relation: 'same', facts: [fact], voices: [] }
const guidelines = { factors: 'F.', antifactors: 'A.', ratings: 'R.' }

describe.runIf(isUpstreamProfile())('the wrapped prompts under an English profile', () => {
  it('keep the step versions they had before the profile had a language', () => {
    expect(GLOSSARY_PROMPT_VERSIONS).toEqual({ naming: 'c5080042', merge: '7f182658', entry: '163547af', helps: 'bdfd3e52' })
    expect(OVERVIEW_PROMPT_VERSIONS).toEqual({
      link: '64dd7b0b',
      found: 'e1624b47',
      foundCheck: '21cc0ae9',
      review: '633f1cc0',
      recenter: 'd36b13e5',
      recenterCheck: '9650cad1',
      stands: '5f318a8f',
    })
    expect(PASS_PROMPT_VERSIONS).toEqual({ judge: '27bb698c', update: '2bede376', note: '6ce8b03f' })
    expect(BACKGROUND_PROMPT_VERSION).toBe('3f3ca4c5')
    expect(CONTEXT_PROMPT_VERSIONS).toEqual({
      question: 'b638a950',
      extract: 'db5b2e23',
      structure: 'ec37b760',
      'figure-check': 'a08d3f91',
      'fact-check': '5eb53ef2',
      'record-check': 'cbfa1d2b',
      draft: '443a1f97',
      'box-check': '5f573f05',
    })
  })

  it('keep the research prompts and the fact check as they were', () => {
    const write = buildWritePromptParts({
      article: { title: 'T', content: 'Text.', publisher: 'Outlet', url: 'https://news.example/a', guidelines, emotionTag: null },
      articleDate: '2026-12-01',
      oldBefore: '2026-11-17',
      sources: [source],
      earlier: [],
    })
    expect(promptText(write)).toMatchSnapshot()
    const repair = buildRepairPromptParts({
      sources: [source],
      earlier: [],
      story: [{ label: 'Title', text: 'T' }],
      repairs: [{ label: 'Title', text: 'T', factIds: null, problems: ['P.'] }],
    })
    expect(promptText(repair)).toMatchSnapshot()
    expect(buildDerivePrompt({ titleLabel: 'L', paragraphs: ['P.'] })).toMatchSnapshot()
    expect(buildLeadPrompt({ titleLabel: 'L', facts: [fact], paragraphs: ['P.'] })).toMatchSnapshot()
    expect(buildFactCheckPrompt([], [], [])).toMatchSnapshot()
    expect(buildFactCheckPrompt([], [], [], { article: true })).toMatchSnapshot()
  })
})
