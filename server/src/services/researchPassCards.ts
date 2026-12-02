/**
 * A research pass's card steps (`.context/research-passes.md`, "The steps", steps 2 and 9): the
 * structure call on the pages' facts without fields, before the fact check (`structureStep`), and,
 * after the article, the cards: context's runner (`runCards`) over the pool's supported facts and the
 * linked earlier stories' offered ones, its questions framed against the new version's text when the
 * pass made one (`writeCards`). What its searches find joins the pool with its verdicts, and a cited
 * offered fact joins under the ref the card cites. No I/O of its own: the call and the searches are
 * the pass's.
 */
import type { StoryText } from '../prompts/storyContext.js'
import { runCards } from './contextCards.js'
import type { PassDeps, PassInput } from './researchPass.js'
import type { WorkingPool } from './researchPassPool.js'
import { madeQueries, readPages } from './researchPassPlan.js'
import { contextFact, usable, type ArticleVersionData, type PoolFact } from './researchPool.js'
import type { ContextFactData, DraftBox } from './storyContextChecks.js'
import { storyLayout, type StoryLayout } from './storyContextLayout.js'
import { checkFacts, CONTEXT_PROMPT_VERSIONS, structureFacts, type ContextRunRecord, type ContextStepCall } from './storyContextPipeline.js'
import { boxRefs } from './storyContextRecords.js'

/** The text the cards read: the title and the layout's items. */
function storyText(title: string, storyDay: string, layout: StoryLayout): StoryText {
  return { title, date: storyDay, paragraphs: layout.paragraphs, points: layout.points, caveats: layout.caveats }
}

/** The places the cards are written for: the new version's when the pass made one, else the story's as readers see it. */
export function cardsLayout(input: Pick<PassInput, 'story' | 'current'>, version: ArticleVersionData | null): StoryLayout {
  if (!version) return input.current.layout
  return storyLayout({
    url: input.story.original.url,
    summary: version.summary,
    relevanceReasons: version.relevanceReasons,
    antifactors: version.antifactors,
    research: version.research,
  })
}

/** Step 2: the structure call on the pages' facts without fields; their answers stored in the pool. Throws on a failure. */
export async function structureStep(pool: WorkingPool, call: ContextStepCall, context: ContextRunRecord): Promise<void> {
  const toStructure = pool.pages().flatMap(s => pool.factsOf(s, f => f.structured === null).map(f => ({ s, f })))
  const structure = await structureFacts(
    toStructure.map(({ s, f }) => ({
      id: f.ref,
      statement: f.statement,
      supportingSentence: f.supportingSentence,
      measures: f.measures,
      source: { outlet: s.outlet, date: s.date, kind: s.kind },
    })),
    call,
  )
  for (const [ref, answer] of structure.answers)
    pool.update(ref, { structured: { ...answer, by: { model: structure.model, promptVersion: CONTEXT_PROMPT_VERSIONS.structure } } })
  context.facts.research = toStructure.length
  context.facts.leftOut = toStructure.length - structure.answers.size
}

export type CardsResult =
  | { kind: 'written'; boxes: DraftBox[]; facts: Map<string, ContextFactData>; writer: { model: string; promptVersion: string } | null }
  | { kind: 'skipped' }
  | { kind: 'error'; err: unknown }

export interface CardsStepInput {
  input: PassInput
  pool: WorkingPool
  /** Version 1 of a first pass, or a later pass's update; null for none, and the cards read the story as readers see it. */
  version: ArticleVersionData | null
  deps: Pick<PassDeps, 'search' | 'sourcePolicy'>
  call: ContextStepCall
  context: ContextRunRecord
  spent: { credits: number }
  optOutChecked: boolean
}

/**
 * Step 9: the cards from the pool's supported, structured facts and the offered ones, their
 * questions framed against the new version's text (else the story's own). The facts the cards'
 * searches find are checked (`checkFacts`) and join the pool with their verdicts: a judged one as
 * checked, its figure or fields cleared where the checks cleared them, an unjudged one as found, so
 * the next pass judges it whole (and its removals and blanks leave the record, as `storeJudged`
 * does). The offered facts a kept card cites join under the refs the cards cite them by. Skipped for
 * a story research found no fact in; a failure is returned, never thrown, and leaves the pool as it was.
 */
export async function writeCards({ input, pool, version, deps, call, context, spent, optOutChecked }: CardsStepInput): Promise<CardsResult> {
  const pages = pool.pages()
  if (!pages.some(s => pool.factsOf(s).length > 0)) return { kind: 'skipped' }
  // Offered first, so the cards' searches number their pages after the refs the offered facts hold
  const reused = pool.offer(input.reusable)
  const supported = pages.flatMap(s => pool.factsOf(s, f => usable(f) && f.structured !== null).map(f => contextFact(f, s)))
  const layout = cardsLayout(input, version)
  // An offered fact's page holds a reserved ref: a search does not read it again under another
  const pagesRead = readPages({ sources: pool.sources, dropped: input.pool.dropped })
  const known = { ...pagesRead, urls: [...new Set([...pagesRead.urls, ...reused.map(f => f.source.url)])] }
  const found: ContextFactData[] = []
  try {
    const cards = await runCards(
      {
        story: storyText(version?.title ?? input.current.title, input.storyDay, layout),
        title: version?.title ?? input.current.title,
        summary: version?.summary ?? input.current.summary,
        storyDay: input.storyDay,
        layout,
        held: [...supported, ...reused],
        known,
        firstSource: pool.nextPageNumber(),
        voices: new Map(pages.map(s => [s.ref, s.voices])),
        madeQueries: madeQueries(input.pool),
      },
      {
        search: deps.search,
        ...(deps.sourcePolicy ? { sourcePolicy: deps.sourcePolicy } : {}),
        check: async facts => {
          found.push(...facts)
          return checkFacts(facts, call, context)
        },
      },
      call,
      context,
      spent,
    )
    admitFound(pool, cards.found, found, context, optOutChecked)
    const cited = new Set(cards.boxes.flatMap(boxRefs))
    for (const f of reused) if (cited.has(f.ref)) pool.admitOffered(f)
    return { kind: 'written', boxes: cards.boxes, facts: cards.offered, writer: cards.writer }
  } catch (err) {
    return { kind: 'error', err }
  }
}

/** The facts the cards' searches found, into the pool: a judged one as checked, an unjudged one as found (`writeCards`). */
function admitFound(pool: WorkingPool, checked: ContextFactData[], asFound: ContextFactData[], context: ContextRunRecord, optOutChecked: boolean): void {
  const original = new Map(asFound.map(f => [f.ref, f]))
  const unjudged = new Set(checked.filter(f => f.verdict === 'unjudged').map(f => f.ref))
  context.removedFigures = context.removedFigures.filter(r => !unjudged.has(r.ref))
  context.blankedFields = context.blankedFields.filter(b => !unjudged.has(b.ref))
  const checkedBy: NonNullable<PoolFact['checkedBy']> = {
    model: [...context.calls].reverse().find(c => c.step === 'fact-check')?.model ?? 'unknown',
    promptVersion: CONTEXT_PROMPT_VERSIONS['fact-check'],
    passId: pool.passId,
  }
  pool.admitGapFacts(
    checked.map(f => (f.verdict === 'unjudged' ? (original.get(f.ref) ?? f) : f)),
    optOutChecked,
    checkedBy,
  )
}
