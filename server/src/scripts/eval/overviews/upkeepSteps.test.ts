import { describe, expect, it } from 'vitest'
import type { ReviewDeps } from '../../../services/overviewReview.js'
import { standsFacts, type MemberFact, type StandsDeps } from '../../../services/overviewStands.js'
import { newOverviewRow } from '../../../services/overviewChanges.js'
import type { Charter, LinkStory, Role } from '../../../services/overviewTypes.js'
import { runUpkeep } from '../../../services/overviewUpkeep.js'
import type { PoolFact, PoolSource } from '../../../services/researchPool.js'
import type { AnswerKey } from './keySchema.js'
import { linkKeys } from './linkScore.js'
import { createSandbox, type Sandbox, type SandboxDecision, type SandboxEntry, type SandboxOverview } from './overviewSandbox.js'
import { halfOf } from './contextScore.js'
import { LABEL_DEVELOPMENTS } from './developmentHalves.js'
import type { KeyFile } from './keyFiles.js'
import { checkpointStories, passPoolStories, poolMemberFacts } from './passPool.js'
import { recentersOf } from './replay.js'
import { PLANTED_JOINS, plantedCase } from './review.js'
import { keyRole, standsFactFixtures } from './stands.js'
import { sandboxUpkeep } from './upkeepSandbox.js'

type Entry = AnswerKey['entries'][number]

const entry = (slug: string, date: string, over: Partial<Entry> = {}): Entry => ({
  slug,
  date,
  title: slug,
  join: 'must',
  role: 'routine',
  kind: null,
  values: [],
  statuses: [],
  why: 'belongs',
  ...over,
})

const story = (id: string, date: string, over: Partial<LinkStory> = {}): LinkStory => ({
  id,
  title: `Title ${id}`,
  label: `Label ${id}`,
  summary: `Summary ${id}.`,
  datePublished: new Date(`${date}T08:00:00Z`),
  date,
  issueId: null,
  facts: [],
  ...over,
})

const source = (ref: string, over: Partial<PoolSource> = {}): PoolSource => ({
  id: `src-${ref}`,
  ref,
  origin: 'search',
  earlierStoryId: null,
  url: `https://example.org/${ref}`,
  outlet: 'Outlet',
  title: `Page ${ref}`,
  date: '2026-05-01',
  kind: 'news-report',
  country: 'DR Congo',
  relation: 'same-development',
  favicon: null,
  usedRawContent: false,
  voices: [],
  optOutChecked: true,
  firstPassId: 'pass-1',
  ...over,
})

const fact = (id: string | null, ref: string, sourceRef: string, statement: string): PoolFact => ({
  id,
  ref,
  sourceRef,
  reusedFromId: null,
  supportingSentence: `${statement} (as reported)`,
  passage: null,
  supportFound: true,
  statement,
  measures: '',
  slot: null,
  structured: {
    value: 120,
    valueHigh: null,
    unit: 'cases',
    approx: 'exact',
    provisional: false,
    counted: 'confirmed cases',
    place: 'North Kivu',
    asOf: '2026-05-01',
    credited: '',
    creditedKind: null,
    validity: 'fast',
    by: { model: 'm', promptVersion: 'v' },
  },
  extractedBy: { model: 'm', promptVersion: 'v' },
  verdict: 'supported',
  verdictProblem: null,
  checkedBy: { model: 'm', promptVersion: 'v', passId: 'pass-1' },
  status: 'unreviewed',
  firstPassId: 'pass-1',
  drop: null,
})

describe('keyRole', () => {
  it("takes a turning point's kind when it is one of production's, and none for a routine entry", () => {
    expect(keyRole(entry('a', '2026-05-01', { role: 'turning_point', kind: 'spread' }))).toEqual({ role: 'turning_point', roleKind: 'spread' })
    expect(keyRole(entry('a', '2026-05-01', { role: 'turning_point', kind: 'surprise' }))).toEqual({ role: 'turning_point', roleKind: null })
    expect(keyRole(entry('a', '2026-05-01', { kind: 'spread' }))).toEqual({ role: 'routine', roleKind: null })
  })
})

describe('plantedCase', () => {
  const key: AnswerKey = {
    schemaVersion: 2,
    id: 'ebola',
    title: 'Ebola in eastern DR Congo',
    charter: { in: 'The outbreak.', out: ['Uganda'], endEvent: 'Declared over.' },
    figures: [],
    entries: [
      entry('e1', '2026-05-01', { role: 'turning_point', kind: 'milestone' }),
      entry('e2', '2026-05-03'),
      entry('e3', '2026-05-05'),
      entry('e4', '2026-05-07'),
      entry('o1', '2026-05-08', { join: 'optional' }),
    ],
    nearMisses: ['n1', 'n2', 'n3'].map(slug => ({ slug, date: '2026-05-04', title: slug, why: 'same place' })),
    responses: [],
    notes: '',
  }
  const stories = new Map<string, LinkStory | null>([
    ...['e1', 'e2', 'e3', 'e4', 'o1'].map((s, i) => [s, story(`id-${s}`, `2026-05-0${i + 1}`)] as const),
    ['n1', story('id-n1', '2026-05-04')],
    ['n2', null],
    ['n3', story('id-n3', '2026-05-04')],
  ])

  it("plants near misses as joins, flips one must entry's role and empties OUT, and scores the other must entries as correct", () => {
    const p = plantedCase(key, stories)!
    expect(p.plantedJoins).toEqual(['planted:n1', 'planted:n3'].slice(0, PLANTED_JOINS))
    expect(p.plantedRole).toEqual({ entryId: 'key:e3', keyRole: { role: 'routine', roleKind: null } })
    expect(p.correct.map(c => c.entryId)).toEqual(['key:e1', 'key:e2', 'key:e4'])
    expect(p.review.charter).toEqual({ ...key.charter, out: [] })
    const flipped = p.review.entries.find(e => e.entryId === 'key:e3')!
    expect(flipped.role).toEqual({ role: 'turning_point', roleKind: 'milestone' })
    // The optional entry is neither planted nor scored, and the entries are shown in date order (e4 and the plants share a day)
    expect(p.review.entries.map(e => e.entryId)).toEqual(['key:e1', 'key:e2', 'key:e3', 'key:e4', 'planted:n1', 'planted:n3'])
  })

  it('flips the must entry nearest the middle that does not accept either role, and plants no flip when all do', () => {
    const marked = (slugs: string[]): AnswerKey => ({ ...key, entries: key.entries.map(e => (slugs.includes(e.slug) ? { ...e, eitherRole: true } : e)) })
    expect(plantedCase(marked(['e2']), stories)!.plantedRole).toMatchObject({ entryId: 'key:e3' })
    const p = plantedCase(marked(['e3']), stories)!
    expect(p.plantedRole).toEqual({ entryId: 'key:e2', keyRole: { role: 'routine', roleKind: null } })
    expect(plantedCase(marked(['e2', 'e3']), stories)!.plantedRole).toMatchObject({ entryId: 'key:e4' })
    expect(p.correct.find(c => c.entryId === 'key:e3')).toMatchObject({ eitherRole: true })
    const none = plantedCase(marked(['e1', 'e2', 'e3', 'e4']), stories)!
    expect(none.plantedRole).toBeNull()
    expect(none.correct.map(c => c.entryId)).toEqual(['key:e1', 'key:e2', 'key:e3', 'key:e4'])
  })

  it('plants nothing in a development with fewer than 3 must entries published here', () => {
    expect(plantedCase(key, new Map([...stories, ['e3', null], ['e4', null]]))).toBeNull()
  })
})

const days = (n: number) => Array.from({ length: n }, (_, i) => `2026-05-${String(i + 1).padStart(2, '0')}`)
const key = (id: string, entries: Entry[]): AnswerKey => ({
  schemaVersion: 1,
  id,
  title: id,
  charter: { in: 'In.', out: [], endEvent: 'End.' },
  figures: [],
  entries,
  nearMisses: [],
  responses: [],
  centers: [],
  notes: '',
})

describe('checkpointStories', () => {
  it('takes the newest must entries on or before each checkpoint, once each, in key order', () => {
    // Checkpoints at e4, e8 and e12; e1, e5 and e9 are read by none and never researched
    const k = key(
      'ebola',
      days(12).map((d, i) => entry(`e${i + 1}`, d)),
    )
    expect(checkpointStories(k)).toEqual(['e2', 'e3', 'e4', 'e6', 'e7', 'e8', 'e10', 'e11', 'e12'])
  })

  it("counts a story of the checkpoint's day after the checkpoint's own entry, and never an optional entry", () => {
    const k = key('ebola', [
      entry('e1', '2026-05-01'),
      entry('e2', '2026-05-02'),
      entry('e3', '2026-05-03'),
      entry('e4', '2026-05-04'),
      entry('e5', '2026-05-04'),
      entry('o1', '2026-05-04', { join: 'optional' }),
      entry('e6', '2026-05-08'),
    ])
    // Checkpoints on 2026-05-02, 2026-05-04 (e4's day, which e5 shares) and 2026-05-08
    expect(checkpointStories(k, 1)).toEqual(['e2', 'e5', 'e6'])
    expect(checkpointStories(k, 2)).toEqual(['e1', 'e2', 'e4', 'e5', 'e6'])
  })

  it("reads a center's entries from its from on, at the base checkpoints, after the base ones", () => {
    const base = key(
      'ebola',
      days(6).map((d, i) => entry(`e${i + 1}`, d)),
    )
    const center = {
      from: '2026-05-03',
      title: 'Wider',
      charter: { in: 'Wider.', out: [], endEvent: null },
      why: 'It spread',
      entries: [entry('w1', '2026-05-05'), entry('w2', '2026-05-05')],
      nearMisses: [],
      responses: [],
      reviewed: true,
    }
    // Checkpoints on 2026-05-02, 05-04 and 05-06, as without the center; at the last the newest three are w1, w2 and e6
    expect(checkpointStories({ ...base, centers: [center] })).toEqual(['e1', 'e2', 'e3', 'e4', 'e6', 'w1', 'w2'])
  })

  it('takes every must entry of a development too small to leave any out', () => {
    const k = key(
      'pabs',
      days(4).map((d, i) => entry(`p${i + 1}`, d)),
    )
    expect(checkpointStories(k)).toEqual(['p1', 'p2', 'p3', 'p4'])
  })
})

describe('passPoolStories', () => {
  const file = (k: AnswerKey): KeyFile => ({ file: `${k.id}.json`, key: k, errors: [] })
  // A judged development, a tuned one and a label key, each with must entries of both slug halves and an optional one
  const slugs = days(12).map((_d, i) => `story-${i + 1}`)
  const judged = key('ebola-drc-2026', [...slugs.slice(0, 6).map((s, i) => entry(s, days(6)[i]!)), entry('opt-1', '2026-05-07', { join: 'optional' })])
  const tuned = key(
    'iran-war-2026',
    slugs.slice(6).map((s, i) => entry(s, days(6)[i]!)),
  )
  const label = key(LABEL_DEVELOPMENTS[0]!, [entry('label-1', '2026-05-01'), entry(slugs[0]!, '2026-05-01')])
  const files = [file(judged), file(tuned), file(label)]

  it("researches the judged developments' checkpoint stories by default", () => {
    expect(passPoolStories(files, 'judge')).toEqual({ slugs: checkpointStories(judged), mustEntries: 6 })
  })

  it("researches every must entry the update step reads in the half, by the slug's half, the label keys left out", () => {
    const expected = slugs.filter(s => halfOf(s) === 'judge')
    expect(expected.length).toBeGreaterThan(1)
    expect(expected.length).toBeLessThan(slugs.length)
    const all = passPoolStories(files, 'judge', undefined, 'update')
    expect([...all.slugs].sort()).toEqual([...expected].sort())
    expect(all.mustEntries).toBe(expected.length)
    expect([...passPoolStories(files, 'tune', undefined, 'update').slugs].sort()).toEqual(slugs.filter(s => halfOf(s) === 'tune').sort())
  })

  it('orders them in turn from each development, in a fixed hash order within each, so a --limit takes a spread sample', () => {
    const { slugs: order } = passPoolStories(files, 'all', undefined, 'update')
    const devOf = (s: string) => (slugs.indexOf(s) < 6 ? 'ebola' : 'iran')
    // Alternating developments while both have stories left
    expect(order.slice(0, 2).map(devOf).sort()).toEqual(['ebola', 'iran'])
    expect(order.slice(2, 4).map(devOf).sort()).toEqual(['ebola', 'iran'])
    // Not the key's date order, and the same every time
    expect(order.filter(s => devOf(s) === 'ebola')).not.toEqual(slugs.slice(0, 6))
    expect(passPoolStories(files, 'all', undefined, 'update').slugs).toEqual(order)
    expect(passPoolStories(files, 'all', 3, 'update')).toEqual({ slugs: order.slice(0, 3), mustEntries: 12 })
  })
})

describe('poolMemberFacts', () => {
  it("gives a pass's page facts to the stands with an id each, never an earlier story's", () => {
    const pool = {
      sources: [source('S1'), source('E1', { origin: 'earlier', earlierStoryId: 'old' })],
      facts: [
        fact(null, 'S1F1', 'S1', 'Cases rose to 120.'),
        fact('row-2', 'S1F2', 'S1', 'Deaths rose.'),
        fact(null, 'E1F1', 'E1', 'Old.'),
        fact(null, 'S9F1', 'S9', 'No source.'),
      ],
    }
    const facts = poolMemberFacts('story-1', pool)
    expect(facts.map(f => [f.storyId, f.published, f.fact.id, f.source.ref])).toEqual([
      ['story-1', true, 'story-1:S1F1', 'S1'],
      ['story-1', true, 'row-2', 'S1'],
    ])
  })
})

describe('standsFactFixtures', () => {
  it("samples the kept lines with their cited facts' sentences as evidence, and says when fewer were kept", () => {
    const offered = standsFacts([{ storyId: 's', published: true, fact: fact('f1', 'S1F1', 'S1', 'Cases rose to 120.'), source: source('S1') }], '2026-05-02')
    const fixtures = standsFactFixtures(
      [
        { key: 'ebola', day: '2026-05-02', text: 'Cases stand at 120 (as of May 1).', facts: offered.map(o => o.fact) },
        { key: 'ebola', day: '2026-05-09', text: 'Second line.', facts: [] },
      ],
      3,
    )
    expect(fixtures.stories).toBe(1)
    expect(fixtures.facts.map(f => [f.key, f.statement, f.sentence, f.measures])).toEqual([
      ['stands:ebola:2026-05-02:1', 'Cases stand at 120 (as of May 1).', 'Cases rose to 120. (as reported)', 'confirmed cases'],
      ['stands:ebola:2026-05-09:2', 'Second line.', '', ''],
    ])
    expect(fixtures.shortfalls).toEqual(['2 of 3 lines: the stands step kept no more'])
  })
})

describe('the upkeep over the sandbox', () => {
  const routine: Role = { role: 'routine', roleKind: null }
  /** An overview forming from these stories, as production's row and entries hold it. */
  const seed = (
    sandbox: Sandbox,
    title: string,
    charter: Charter,
    members: LinkStory[],
    joinedAt: (s: LinkStory) => Date = s => s.datePublished,
  ): SandboxOverview => {
    for (const s of members) sandbox.stories.set(s.id, s)
    const id = 'o1'
    const o: SandboxOverview = {
      ...newOverviewRow({ id, title, issueId: null, charter, charterModel: 'm', charterPromptVersion: 'v', foundedAt: members[0]!.datePublished }),
      scope: 'forming',
      lastEntryAt: members.at(-1)!.datePublished,
      entries: members.map((s, i): SandboxEntry => ({
        id: `entry-${i + 1}`,
        overviewId: id,
        storyId: s.id,
        joinedBy: 'pipeline',
        joinedAt: joinedAt(s),
        status: 'active',
        detachedBy: null,
        detachReason: null,
        detachedAt: null,
        locked: false,
        role: 'routine',
        roleKind: null,
        published: true,
        datePublished: s.datePublished,
        title: s.title,
        date: s.date,
      })),
      foundedFrom: [members[0]!.id, members[1]!.id],
      stands: null,
      lastSignature: null,
      lastMarker: null,
      lastUntil: null,
    }
    sandbox.overviews.set(id, o)
    return o
  }

  it("runs production's upkeep on the sandbox: a review that detaches a story, and a stands attempt recorded", async () => {
    const sandbox = createSandbox()
    const members = [story('a', '2026-05-01'), story('b', '2026-05-03'), story('c', '2026-05-05'), story('d', '2026-05-07')]
    const overview = seed(sandbox, 'Ebola in eastern DR Congo', { in: 'The outbreak.', out: [], endEvent: 'Declared over.' }, members)
    let now = new Date('2026-05-07T12:00:00Z')
    const io = sandboxUpkeep(
      sandbox,
      () => [] as MemberFact[],
      () => now,
    )
    const review: ReviewDeps = {
      review: async input => ({
        parsed: {
          entries: input.entries.map((e, i) => ({ id: e.ref, belongs: i < 3 ? 'yes' : 'no', reason: 'Why.', role: 'routine', roleKind: null })),
          charter: overview.charter,
          title: '',
          clearFreeze: false,
        },
        costUsd: 0.02,
        model: 'large',
      }),
    }
    const stands: StandsDeps = {
      write: async () => {
        throw new Error('no stands are written from no facts')
      },
      check: async () => {
        throw new Error('no stands are checked from no facts')
      },
    }
    const tally = await runUpkeep({ ...io, review, stands }, { clock: members[3]!.datePublished, now, today: '2026-05-07' })
    expect(tally.errors).toEqual([])
    expect(tally).toMatchObject({ reviews: 1, standsRefreshes: 1, standsWritten: 0, failed: 0 })
    expect(overview.entries.map(e => e.status)).toEqual(['active', 'active', 'active', 'detached'])
    expect(overview).toMatchObject({
      status: 'open',
      scope: 'ongoing',
      entriesAtLastReview: 3,
      reviewedAt: now,
      stands: null,
    })
    // Public now, so given its slug, and its last entry follows the entries left
    expect([overview.slug, overview.lastEntryAt]).toEqual(['ebola-in-eastern-dr-congo', members[2]!.datePublished])
    expect(overview.lastSignature).not.toBeNull()
    expect(Object.fromEntries(io.safeguards())).toEqual({ 'review detached an entry': 1 })
    expect(sandbox.decisions.map(d => `${d.kind}:${d.outcome}`)).toEqual(['review:reviewed'])

    // The next night nothing it is made of has changed: an overview whose members have no facts is tried once, at no call, and not again
    const reviewedAt = overview.reviewedAt
    now = new Date('2026-05-08T12:00:00Z')
    const next = await runUpkeep({ ...io, review, stands }, { clock: now, now, today: '2026-05-08' })
    expect(next.errors).toEqual([])
    expect(next).toMatchObject({ reviews: 0, standsRefreshes: 0, failed: 0 })
    expect(overview.reviewedAt).toBe(reviewedAt)
  })

  it('records an applied re-center with the development its overview stood for before it: the entries it detached counted, the stories it took in left out', () => {
    const sandbox = createSandbox()
    // The kept development's overview: two of its must entries and two of the war's from earlier wrong joins
    const before = [story('b', '2026-05-01'), story('k2', '2026-05-02'), story('w1', '2026-05-03'), story('w2', '2026-05-04')]
    const taken = [story('i1', '2026-05-05'), story('i2', '2026-05-06'), story('i3', '2026-05-07')]
    const o = seed(sandbox, 'Kept, widened', { in: 'In.', out: [], endEvent: null }, [...before, ...taken])
    // The re-center detached k2 and took in three more of the war's: by its members now, the overview stands for the war
    Object.assign(o.entries[1]!, { status: 'detached', detachedBy: 'recenter', detachReason: 'recenter' })
    const key = (id: string, slugs: string[], nearMisses: string[] = []): AnswerKey => ({
      schemaVersion: 1,
      id,
      title: id,
      charter: { in: 'In.', out: [], endEvent: null },
      figures: [],
      entries: slugs.map(s => entry(s, '2026-05-01')),
      nearMisses: nearMisses.map(slug => ({ slug, date: '2026-05-01', title: slug, why: 'looks alike' })),
      responses: [],
      centers: [],
      notes: '',
    })
    const index = linkKeys([key('kept', ['b', 'k2'], ['i3'])], [key('war', ['w1', 'w2', 'i1', 'i2', 'i3'])])
    const decision = (over: Partial<SandboxDecision>): SandboxDecision => ({
      id: 'd1',
      kind: 'recenter',
      outcome: 'recentered',
      overviewId: o.id,
      storyId: null,
      inputs: { joined: taken.map(s => s.id), detached: [o.entries[1]!.id] },
      answer: null,
      model: null,
      promptVersion: null,
      confidence: null,
      costUsd: 0,
      actor: 'recenter',
      undone: false,
      ...over,
    })
    const recorded = recentersOf(
      [decision({}), decision({ outcome: 'refused' }), decision({ kind: 'review' })],
      sandbox,
      { index, slugOf: id => id },
      '2026-05-07',
    )
    // Scored as the kept development's, a false re-center, with the kept key's near miss among the stories it took in
    expect(recorded).toEqual([
      { overviewId: o.id, day: '2026-05-07', development: 'kept', title: 'Kept, widened', joined: ['i1', 'i2', 'i3'], nearMissesJoined: ['i3'] },
    ])
  })

  it("applies each upkeep write by the lifecycle's rules and counts the safeguards that fired", async () => {
    const sandbox = createSandbox()
    // a was published two days before the run, b and c within its night
    const members = [story('a', '2026-05-01'), story('b', '2026-05-02'), story('c', '2026-05-02')]
    const o = seed(sandbox, 'Old title', { in: 'In.', out: [], endEvent: 'End.' }, members, () => new Date('2026-05-02T10:00:00Z'))
    const now = new Date('2026-05-02T12:00:00Z')
    const io = sandboxUpkeep(
      sandbox,
      () => [],
      () => now,
    )
    const [state] = await io.states()
    // Only the joins of stories published within the night count toward a burst
    expect(state).toMatchObject({ id: 'o1', activeEntries: 3, burstJoins: 2, burstAt: null, unpublished: [] })

    await io.applyStatus(state!, [{ kind: 'status', from: 'open', to: 'quiet', reason: 'quiet' }], now)
    expect(o.status).toBe('quiet')
    await io.applyStatus(state!, [{ kind: 'status', from: 'quiet', to: 'closed', reason: 'faded' }], now)
    expect(o).toMatchObject({ status: 'closed', closedReason: 'faded', closedAt: now })
    // A move computed from another state is not applied
    await io.applyStatus(state!, [{ kind: 'scope', from: 'ongoing', to: 'single' }], now)
    expect(o.scope).toBe('forming')

    await io.applyBurst(state!)
    await io.applyBurst(state!)
    expect(o).toMatchObject({ frozen: true, frozenBy: 'burst', frozenAt: now, joinsCountedFrom: now })
    const review = await io.reviewCase('o1')
    expect(review).toMatchObject({ frozen: true })
    expect(review!.entries.map(e => [e.entryId, e.label, e.locked])).toEqual([
      ['entry-1', 'Label a', false],
      ['entry-2', 'Label b', false],
      ['entry-3', 'Label c', false],
    ])
    expect(await io.reviewCase('gone')).toBeNull()

    const turning: Role = { role: 'turning_point', roleKind: 'spread' }
    await io.applyReview(review!, {
      trigger: 'burst',
      outcome: 'reviewed',
      actions: [
        { kind: 'relabel', entryId: 'entry-1', storyId: 'a', from: routine, to: turning },
        { kind: 'narrow', added: ['Uganda'], charter: { ...o.charter, out: ['Uganda'] } },
        { kind: 'retitle', from: 'Old title', to: 'New title' },
        { kind: 'unfreeze' },
      ],
      refusals: [{ what: 'charter', reason: 'rewrites IN' }],
      kept: 3,
      scope: 'ongoing',
      brake: null,
    } as never)
    expect(o).toMatchObject({ title: 'New title', frozen: false, frozenBy: null, scope: 'ongoing', entriesAtLastReview: 3, reviewedAt: now, slug: 'new-title' })
    expect(o.charter.out).toEqual(['Uganda'])
    expect([o.entries[0]!.role, o.entries[0]!.roleKind]).toEqual(['turning_point', 'spread'])
    await io.applyReview(review!, { outcome: 'failed' } as never)
    expect(o.reviewedAt).toEqual(now)

    const [stands] = await io.standsCases('2026-05-02')
    expect(stands).toMatchObject({ overviewId: 'o1', title: 'New title', members: [], lastSignature: null, unchanged: false })
    const record = (signature: string | null) => ({ signature, marker: stands!.marker, until: null })
    await io.applyStands(stands!, { outcome: 'written', sentences: [{ text: 'S.', facts: ['f1'] }], doing: [] } as never, record('sig-1'), '2026-05-02')
    expect(o).toMatchObject({ lastSignature: 'sig-1', stands: { sentences: [{ text: 'S.', facts: ['f1'] }], doing: [], asOf: '2026-05-02' } })
    // Nothing it is made of changed: the next run reads no facts for it
    expect((await io.standsCases('2026-05-03'))[0]!.unchanged).toBe(true)
    await io.applyStands(stands!, { outcome: 'failed' } as never, record(null), '2026-05-03')
    expect(o.lastSignature).toBe('sig-1')
    await io.applyStands(stands!, { outcome: 'too_few_facts' } as never, record('sig-2'), '2026-05-04')
    expect(o).toMatchObject({ lastSignature: 'sig-2', stands: null })
    expect(await io.auditPicks(now)).toEqual([])
    await io.applyAudit(review!, {} as never)

    expect(Object.fromEntries(io.safeguards())).toEqual({
      'burst froze an overview': 1,
      'review relabeled a role': 1,
      'review narrowed the charter': 1,
      'review answers refused': 1,
    })
  })
})
