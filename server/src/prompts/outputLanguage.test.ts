/**
 * The site's language in the prompts (`.context/site-profile.md`, "Language"): every prompt whose
 * output readers see carries the one output-language block when the profile's language is not
 * English, and none when it is, so this site's prompts stay byte for byte what they were (the
 * snapshots in siteProfile.test.ts and promptInputs.test.ts hold that). Internal prompts, whose
 * answers are ids, ratings, tags and verdicts, never carry it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { outputLanguageBlock, withOutputLanguage } from './outputLanguage.js'

const BLOCK = '<OUTPUT_LANGUAGE>'

describe('the output-language block', () => {
  it('is empty for English, so a prompt stays as it is', () => {
    for (const tag of ['en', 'en-GB']) {
      expect(outputLanguageBlock(tag)).toBe('')
      expect(withOutputLanguage('<ROLE>…</ROLE>', tag)).toBe('<ROLE>…</ROLE>')
    }
  })

  it('names the language and comes before everything else for any other language', () => {
    const block = outputLanguageBlock('es-CL')
    expect(block).toContain(BLOCK)
    expect(block).toContain('Spanish (Chile)')
    expect(withOutputLanguage('<ROLE>…</ROLE>', 'es-CL')).toBe(`${block}\n\n<ROLE>…</ROLE>`)
  })
})

// ---------------------------------------------------------------------------
// Every prompt, built under a profile of the given language
// ---------------------------------------------------------------------------

const story = { title: 'Title', date: '2026-12-01', paragraphs: [{ id: 'P1', text: 'Paragraph.' }], points: [{ id: 'W1', text: 'Point.' }], caveats: [] }
const fact = { id: 'S1F1', statement: 'A statement.', supportingSentence: 'A sentence.', measures: '' }
const source = { id: 'S1', outlet: 'Outlet', kind: 'news', country: 'unknown', date: '2026-12-01', relation: 'same', facts: [fact], voices: [] }
const guidelines = { factors: 'F.', antifactors: 'A.', ratings: 'R.' }
const linkStory = {
  id: 'a',
  title: 'T',
  label: 'L',
  summary: 'S.',
  datePublished: new Date('2026-12-01T00:00:00Z'),
  date: '2026-12-01',
  issueId: null,
  facts: [],
}
const charter = { in: 'In.', out: [], endEvent: null }
const repair = {
  sources: [source],
  earlier: [],
  story: [{ label: 'Title', text: 'T' }],
  repairs: [{ label: 'Title', text: 'T', factIds: null, problems: ['P.'] }],
}
const post = { id: 's1', title: 'Title', titleLabel: 'Label', summary: 'Summary.', relevanceSummary: 'Why.', maxChars: 200 }

type Built = { name: string; text: string; stable?: string }

/** The prompts built with the profile's language set to `language`, from freshly loaded modules. */
async function promptsUnder(language: string): Promise<{ reader: Built[]; internal: Built[] }> {
  vi.resetModules()
  vi.doMock('../lib/siteProfile.js', async importOriginal => {
    const actual = await importOriginal<typeof import('../lib/siteProfile.js')>()
    return { ...actual, siteProfile: { ...actual.siteProfile, language } }
  })
  const assess = await import('./assess.js')
  const background = await import('./background.js')
  const bluesky = await import('./bluesky.js')
  const cards = await import('./contextCards.js')
  const glossary = await import('./glossary.js')
  const mastodon = await import('./mastodon.js')
  const overviews = await import('./overviews.js')
  const podcast = await import('./podcast.js')
  const research = await import('./research.js')
  const pass = await import('./researchPass.js')
  const preassess = await import('./preassess.js')
  const select = await import('./select.js')
  const { promptText } = await import('../lib/promptCache.js')

  const parts = (name: string, p: { stable: string; data: string }): Built => ({ name, text: promptText(p), stable: p.stable })
  const cardType = { name: 'explainer', question: cards.EXPLAINER_QUESTION, draft: cards.EXPLAINER_DRAFT }
  const reader: Built[] = [
    parts('assess', assess.buildAssessPromptParts('T', 'Text.', 'Outlet', 'https://news.example/a', guidelines, 'uplifting')),
    { name: 'background', text: background.buildBackgroundPrompt({ article: 'Article.', sources: [source], earlier: [] }) },
    { name: 'bluesky post', text: bluesky.buildBlueskyPostPrompt(post) },
    { name: 'mastodon post', text: mastodon.buildMastodonPostPrompt(post) },
    parts('context card draft', cards.buildDraftPromptParts(cardType, { story, question: 'Q?', facts: [] })),
    { name: 'glossary naming', text: glossary.buildNamingPrompt([{ id: 'a', text: 'Text.' }]) },
    { name: 'glossary merge', text: glossary.buildMergePrompt({ newTerms: [{ term: 'term', stories: 2 }], headwords: [] }) },
    { name: 'glossary entry', text: glossary.buildEntryPrompt({ headword: 'Term', sources: [source] }) },
    { name: 'overview founding', text: overviews.buildFoundPrompt({ a: linkStory, b: linkStory }) },
    parts('overview stands', overviews.buildStandsPromptParts({ title: 'T', entries: [], facts: [], today: '2026-12-01', maxSentences: 4, maxDoing: 2 })),
    { name: 'overview review', text: overviews.buildReviewPrompt({ title: 'T', charter, frozen: false, entries: [] }) },
    { name: 'overview re-center', text: overviews.buildRecenterPrompt({ title: 'T', charter, entries: [], stories: [] }) },
    ...(['weekly', 'standalone', 'uplifting'] as const).map(kind => ({
      name: `podcast ${kind}`,
      text: podcast.buildPodcastPrompt([], { min: 4200, max: 6200, aim: 4900 }, kind),
    })),
    parts(
      'research write',
      research.buildWritePromptParts({
        article: { title: 'T', content: '', publisher: 'Outlet', url: 'https://news.example/a', guidelines, emotionTag: null },
        articleDate: '2026-12-01',
        oldBefore: '2026-11-17',
        sources: [source],
        earlier: [],
      }),
    ),
    parts('research repair', research.buildRepairPromptParts(repair)),
    { name: 'research derive', text: research.buildDerivePrompt({ titleLabel: 'L', paragraphs: ['P.'] }) },
    { name: 'research lead', text: research.buildLeadPrompt({ titleLabel: 'L', facts: [fact], paragraphs: ['P.'] }) },
    parts('research pass update', pass.buildUpdateRewritePromptParts(repair)),
  ]
  const internal: Built[] = [
    parts('pre-assessment', preassess.buildPreassessPromptParts([], [])),
    { name: 'selection', text: select.buildSelectPrompt([], 1, '2026-12-01') },
    { name: 'overview link', text: overviews.buildLinkPrompt({ story: linkStory, overviews: [], partners: [] }) },
    { name: 'fact check', text: research.buildFactCheckPrompt([], [], []) },
    { name: 'glossary helps', text: glossary.buildHelpsPrompt({ story: 'Story.', entries: [] }) },
    { name: 'research pass note', text: pass.buildNotePrompt({ changes: [], lines: [] }) },
  ]
  return { reader, internal }
}

describe('the prompts readers see the output of', () => {
  afterEach(() => {
    vi.doUnmock('../lib/siteProfile.js')
    vi.resetModules()
  })

  it('open with the output-language block under a Spanish profile, and the cached ones keep it in the stable part', async () => {
    const { reader } = await promptsUnder('es')
    for (const prompt of reader) {
      expect(prompt.text.startsWith(BLOCK), prompt.name).toBe(true)
      expect(prompt.text.match(new RegExp(BLOCK, 'g')), prompt.name).toHaveLength(1)
      if (prompt.stable !== undefined) expect(prompt.stable.startsWith(BLOCK), prompt.name).toBe(true)
    }
  })

  it('carry no block under an English profile', async () => {
    const { reader } = await promptsUnder('en')
    for (const prompt of reader) expect(prompt.text, prompt.name).not.toContain(BLOCK)
  })

  it('leave the internal prompts without it, whatever the language', async () => {
    const { internal } = await promptsUnder('es')
    for (const prompt of internal) expect(prompt.text, prompt.name).not.toContain(BLOCK)
  })

  it("lets the fact check take a key quote translated into the site's language", async () => {
    const es = (await promptsUnder('es')).internal.find(p => p.name === 'fact check')
    expect(es?.text).toContain('translated into Spanish')
    const en = (await promptsUnder('en')).internal.find(p => p.name === 'fact check')
    expect(en?.text).toContain('translated into English')
  })
})
