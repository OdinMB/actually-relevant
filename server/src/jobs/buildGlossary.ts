/**
 * The glossary step, the `build_glossary` job (`.context/glossary.md`, "The job"), the daily edition's
 * last step: fully automatic, no person approves anything. It runs only while its job is enabled,
 * re-reading that between parts and before each entry and story, so a run by hand of the disabled
 * job does nothing. Five parts, each working off what is left, so the backfill over the archive runs
 * through the same job, oldest first and bounded per run, and a run a restart cut off resumes:
 *
 * 1. naming: published stories never named, oldest first, `namingBatch` a call, at most `namingPerRun`;
 * 2. grouping: keys named in `mergeMinStories` stories or more that no term holds, to the merge call;
 * 3. entries: terms past the threshold (`entryMinStories` within `entryWindowDays`), at most `entriesPerRun`;
 * 4. placement: the stories not looked at since the newest entry, the night's first, then oldest
 *    first; the strict "helps" call only for new pairs the lookup finds, at most `placementCallsPerRun`;
 * 5. retirement: entries that rarely help where they match.
 *
 * Technical failures (a call that gave nothing) leave their item for the next run and count toward
 * the failure share (`recordItems`); a failure of the job never stops its chain (`GOES_ON_PAST_FAILURE`).
 */
import { config } from '../config.js'
import { utcDay } from '../lib/days.js'
import { createLogger } from '../lib/logger.js'
import { notify } from '../lib/notify.js'
import type { Prompt } from '../lib/promptCache.js'
import { sanitizedError } from '../lib/runErrors.js'
import { countOf, recordItems, reportRunResult } from '../lib/runUsage.js'
import { buildHelpsPrompt, buildMergePrompt, buildNamingPrompt, GLOSSARY_PROMPT_VERSIONS } from '../prompts/glossary.js'
import { entrySchema, helpsSchema, mergeSchema, namingSchema, type EntryDraft, type Helps, type Merge, type Naming } from '../schemas/glossary.js'
import { extractionSchema, factCheckSchema, type Extraction, type FactCheck } from '../schemas/research.js'
import { writeEntry, type EntryDeps } from '../services/glossaryEntry.js'
import { aliasMatchers, dueTerms, placementCandidates, planMerge, retires, type LookupEntry } from '../services/glossaryKeys.js'
import {
  activeEntries,
  applyMergePlan,
  markPlaced,
  matchCounts,
  namedKeys,
  retireEntries,
  saveEntry,
  saveMatches,
  saveNamings,
  storiesToName,
  storiesToPlace,
  termRows,
} from '../services/glossaryRecords.js'
import { BUILD_GLOSSARY_JOB, forgetGlossaryEntries, glossaryOn } from '../services/glossarySwitch.js'
import { researchSourcePolicy } from '../services/publisherOptOut.js'
import { contextSearch } from '../services/storyContextSearch.js'
import { structuredCall, type StructuredCallResult } from '../services/structuredCall.js'
import { jobDisplayName } from './jobDisplayName.js'

export { BUILD_GLOSSARY_JOB }

const log = createLogger(BUILD_GLOSSARY_JOB)

export const GLOSSARY_JOB_DISABLED = 'The glossary is switched off: the build_glossary job is disabled on the Jobs page'

/** The step's model calls and its search; a test gives scripted ones. */
export interface GlossaryCalls {
  naming: (prompt: string) => Promise<StructuredCallResult<Naming>>
  merge: (prompt: string) => Promise<StructuredCallResult<Merge>>
  entry: EntryDeps
  helps: (prompt: string) => Promise<StructuredCallResult<Helps>>
}

/** Production's calls: each at its tier and measured effort; the search is story context's (cached, publisher opt-outs honored). */
export const productionGlossaryCalls = (now: Date = new Date()): GlossaryCalls => {
  const g = config.glossary
  return {
    naming: prompt => structuredCall(g.tiers.naming, namingSchema, prompt, { effort: g.efforts.naming }),
    merge: prompt => structuredCall(g.tiers.merge, mergeSchema, prompt, { effort: g.efforts.merge }),
    helps: prompt => structuredCall(g.tiers.helps, helpsSchema, prompt, { effort: g.efforts.helps }),
    entry: {
      search: async query => {
        const answer = await contextSearch({ query, recent: false, endDate: utcDay(now) }, researchSourcePolicy, now)
        return { results: answer.results }
      },
      extract: (_headword, _source, prompt: Prompt) =>
        structuredCall<Extraction>(g.tiers.extract, extractionSchema, prompt, { effort: config.research.extractionEffort }),
      write: prompt => structuredCall<EntryDraft>(g.tiers.entry, entrySchema, prompt),
      check: (prompt: Prompt) => structuredCall<FactCheck>(g.tiers.check, factCheckSchema, prompt),
    },
  }
}

/** At most `n` at once, in order. */
async function inPool<T>(items: readonly T[], n: number, fn: (item: T) => Promise<void>): Promise<void> {
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) await fn(items[next++]!)
    }),
  )
}

export interface GlossaryTally {
  named: number
  namingFailed: number
  grouped: number
  mergeFailed: number
  written: number
  tooFew: number
  entriesFailed: number
  /** Terms due, the backlog this run did not reach. */
  dueLeft: number
  placed: number
  helps: number
  placementFailed: number
  retired: number
  storiesLeft: number
  namingCalls: number
  mergeCalls: number
  /** Entry sentences drafted and dropped by the checks: the failure share's items. */
  sentencesDrafted: number
  sentencesDropped: number
}

const emptyTally = (): GlossaryTally => ({
  namingCalls: 0,
  mergeCalls: 0,
  sentencesDrafted: 0,
  sentencesDropped: 0,
  named: 0,
  namingFailed: 0,
  grouped: 0,
  mergeFailed: 0,
  written: 0,
  tooFew: 0,
  entriesFailed: 0,
  dueLeft: 0,
  placed: 0,
  helps: 0,
  placementFailed: 0,
  retired: 0,
  storiesLeft: 0,
})

/** "Named 12 stories; 3 entries written (1 too short to show); 9 stories looked at, 4 entries placed", with what is left and what failed. */
export function glossarySummary(t: GlossaryTally): string {
  const parts = [
    `Named ${countOf(t.named, 'story', 'stories')}`,
    `${countOf(t.written, 'entry', 'entries')} written${t.tooFew > 0 ? ` (${t.tooFew.toLocaleString('en-US')} too short to show)` : ''}`,
    `${countOf(t.placed, 'story', 'stories')} judged, ${countOf(t.helps, 'entry', 'entries')} placed`,
  ]
  if (t.retired > 0) parts.push(`${countOf(t.retired, 'entry', 'entries')} retired`)
  if (t.dueLeft > 0) parts.push(`${countOf(t.dueLeft, 'entry', 'entries')} left for the next run`)
  if (t.storiesLeft > 0) parts.push(`${countOf(t.storiesLeft, 'story', 'stories')} left to judge`)
  const failed = t.namingFailed + t.mergeFailed + t.entriesFailed + t.placementFailed
  if (failed > 0) parts.push(`${countOf(failed, 'call')} failed (tried again next run)`)
  return parts.join('; ')
}

async function notifyFailing(items: number, failed: number): Promise<void> {
  await notify({
    source: 'jobs',
    severity: 'warning',
    kind: 'step_failing',
    title: `${jobDisplayName(BUILD_GLOSSARY_JOB)}: ${failed.toLocaleString('en-US')} of ${countOf(items, 'item')} failed in the last run`,
    message:
      'A technical problem stopped naming, grouping, writing or placing glossary entries: the AI service or the web search did not answer, or an error of ours. ' +
      'Nothing paused, and what readers see is unchanged. Each item is tried again at the next run. Switch the step off on the Jobs page if it keeps happening.',
    link: '/admin/jobs',
    dedupeKey: `items-failing:${BUILD_GLOSSARY_JOB}`,
    pushFill: { name: BUILD_GLOSSARY_JOB, failed, of: items },
  })
}

/** One run of the step at `now`; `calls` are production's (a test gives scripted ones). */
export async function runBuildGlossaryJob(now: Date = new Date(), calls: GlossaryCalls = productionGlossaryCalls(now)): Promise<GlossaryTally> {
  const tally = emptyTally()
  if (!(await glossaryOn())) {
    log.info('glossary is off; nothing written')
    reportRunResult(`${GLOSSARY_JOB_DISABLED}; nothing written`)
    return tally
  }
  let switchedOff = false
  const keepGoing = async () => {
    if (!switchedOff && !(await glossaryOn())) {
      log.info('glossary switched off; writing nothing else')
      switchedOff = true
    }
    return !switchedOff
  }
  const g = config.glossary

  // 1. Naming
  const toName = await storiesToName(g.namingPerRun)
  const batches: (typeof toName)[] = []
  for (let i = 0; i < toName.length; i += g.namingBatch) batches.push(toName.slice(i, i + g.namingBatch))
  await inPool(batches, g.concurrency, async batch => {
    if (!(await keepGoing())) return
    tally.namingCalls++
    const res = await calls.naming(buildNamingPrompt(batch))
    if (!res.parsed) {
      tally.namingFailed++
      log.warn({ stories: batch.length, outcome: res.outcome }, 'naming a batch failed; it is named again next run')
      return
    }
    const answered = new Map(res.parsed.stories.map(s => [s.id, s.terms]))
    // A story the answer left out has no terms: it is named, so it is not asked again
    const rows = batch.map(s => ({
      storyId: s.id,
      terms: (answered.get(s.id) ?? [])
        .map(t => t.trim())
        .filter(t => t !== '')
        .slice(0, 4),
    }))
    await saveNamings(rows, res.model, now)
    tally.named += rows.length
  })

  // 2. Grouping: keys named often enough that no term holds yet, to the merge call, a chunk at a time
  if (await keepGoing()) {
    const keys = await namedKeys()
    for (let call = 0; call < g.mergeCallsPerRun; call++) {
      const terms = await termRows()
      const held = new Set(terms.flatMap(t => t.keys))
      const open = [...keys.entries()]
        .filter(([key, k]) => !held.has(key) && k.stories.size >= g.mergeMinStories)
        .sort((a, b) => b[1].stories.size - a[1].stories.size)
        .slice(0, g.mergeKeysPerCall)
      if (open.length === 0 || !(await keepGoing())) break
      const storiesOf = (t: (typeof terms)[number]) => new Set(t.keys.flatMap(k => [...(keys.get(k)?.stories.keys() ?? [])])).size
      const headwords = [...terms]
        .sort((a, b) => storiesOf(b) - storiesOf(a))
        .slice(0, g.mergeHeadwords)
        .map(t => t.headword)
      tally.mergeCalls++
      const res = await calls.merge(buildMergePrompt({ newTerms: open.map(([, k]) => ({ term: k.label, stories: k.stories.size })), headwords }))
      if (!res.parsed) {
        tally.mergeFailed++
        log.warn({ keys: open.length, outcome: res.outcome }, 'the merge call failed; its terms are grouped next run')
        break
      }
      const plan = planMerge(
        open.map(([key]) => key),
        res.parsed.terms,
        terms.map(t => ({ id: t.id, headword: t.headword })),
      )
      await applyMergePlan(plan)
      tally.grouped += open.length
    }
  }

  // 3. Entries for the terms past the threshold
  if (await keepGoing()) {
    const keys = await namedKeys()
    const terms = (await termRows()).map(t => {
      const stories = new Map<string, Date>()
      for (const k of t.keys) for (const [id, date] of keys.get(k)?.stories ?? []) stories.set(id, date)
      return { ...t, dates: [...stories.values()] }
    })
    const due = dueTerms(terms, { min: g.entryMinStories, windowDays: g.entryWindowDays })
    const taken = due.slice(0, g.entriesPerRun)
    tally.dueLeft = due.length - taken.length
    await inPool(taken, g.concurrency, async term => {
      if (!(await keepGoing())) {
        tally.dueLeft++
        return
      }
      try {
        const out = await writeEntry(term.headword, calls.entry)
        if (out.kind === 'failed') {
          tally.entriesFailed++
          log.warn({ termId: term.id, headword: term.headword, reason: out.reason }, 'writing an entry failed; it is tried again next run')
          return
        }
        await saveEntry(term.id, out, GLOSSARY_PROMPT_VERSIONS.entry, now)
        tally.sentencesDrafted += out.record.sentences.length
        tally.sentencesDropped += out.record.sentences.filter(s => !s.kept).length
        if (out.status === 'active') tally.written++
        else tally.tooFew++
      } catch (err) {
        tally.entriesFailed++
        log.error({ termId: term.id, error: sanitizedError(err) }, 'writing an entry failed; it is tried again next run')
      }
    })
  }

  // 4. Placement
  if (await keepGoing()) {
    const entries = await activeEntries()
    if (entries.length > 0) {
      const newest = new Date(Math.max(...entries.map(e => e.createdAt.getTime())))
      const lookup: LookupEntry[] = entries.map(e => ({
        id: e.id,
        termId: e.termId,
        createdAt: e.createdAt,
        matchers: aliasMatchers([e.headword, ...e.aliases]),
      }))
      const byId = new Map(entries.map(e => [e.id, e]))
      const terms = await termRows()
      const termOfKey = new Map(terms.flatMap(t => t.keys.map(k => [k, t.id] as const)))
      const nightFrom = now.getTime() - 2 * 86_400_000
      const stories = (await storiesToPlace(newest)).sort((a, b) => {
        const an = a.datePublished.getTime() >= nightFrom
        const bn = b.datePublished.getTime() >= nightFrom
        return an !== bn ? (an ? -1 : 1) : a.datePublished.getTime() - b.datePublished.getTime()
      })
      const nothingNew: string[] = []
      const toJudge: { story: (typeof stories)[number]; candidates: ReturnType<typeof placementCandidates> }[] = []
      for (const story of stories) {
        const candidates = placementCandidates(story, lookup, termOfKey)
        if (candidates.length === 0) nothingNew.push(story.id)
        else toJudge.push({ story, candidates })
      }
      await markPlaced(nothingNew, now)
      const judged = toJudge.slice(0, g.placementCallsPerRun)
      tally.storiesLeft = toJudge.length - judged.length
      await inPool(judged, g.concurrency, async ({ story, candidates }) => {
        if (!(await keepGoing())) {
          tally.storiesLeft++
          return
        }
        const refs = candidates.map((c, i) => ({ ...c, ref: `G${i + 1}` }))
        const res = await calls.helps(
          buildHelpsPrompt({
            story: story.text,
            entries: refs.map(r => ({ ref: r.ref, headword: byId.get(r.entryId)!.headword, first: byId.get(r.entryId)!.first })),
          }),
        )
        if (!res.parsed) {
          tally.placementFailed++
          return
        }
        const verdicts = new Map(res.parsed.entries.map(e => [e.ref, e.verdict]))
        // An entry the answer left out is judged at the next run
        const matches = refs.flatMap(r => {
          const verdict = verdicts.get(r.ref)
          return verdict ? [{ entryId: r.entryId, verdict, via: r.via }] : []
        })
        try {
          await saveMatches(story.id, matches, res.model, now)
          tally.placed++
          tally.helps += matches.filter(m => m.verdict === 'helps').length
        } catch (err) {
          tally.placementFailed++
          log.error({ storyId: story.id, error: sanitizedError(err) }, 'saving a story’s glossary matches failed; it is judged again next run')
        }
      })
    }
  }

  // 5. Retirement
  if (await keepGoing()) {
    const counts = await matchCounts()
    const ids = [...counts.entries()].filter(([, c]) => retires(c, { minJudged: g.retireMinJudged, helpsShare: g.retireHelpsShare })).map(([id]) => id)
    tally.retired = await retireEntries(ids, now)
  }
  // An entry shows once it helps beside a story: a placement can show one, as a retirement hides one
  if (tally.retired > 0 || tally.helps > 0) forgetGlossaryEntries()

  // The failure share reads the sentences written and those the checks dropped; technical failures have their own notice
  recordItems(tally.sentencesDrafted, tally.sentencesDropped)
  const attempts = tally.namingCalls + tally.mergeCalls + tally.written + tally.tooFew + tally.entriesFailed + tally.placed + tally.placementFailed
  const failed = tally.namingFailed + tally.mergeFailed + tally.entriesFailed + tally.placementFailed
  log.info({ ...tally }, 'glossary run finished')
  if (attempts >= g.failedItemsMin && failed / attempts > config.jobs.failureShare.share) await notifyFailing(attempts, failed).catch(() => {})
  reportRunResult(switchedOff ? `${glossarySummary(tally)}; switched off during the run` : glossarySummary(tally))
  return tally
}
