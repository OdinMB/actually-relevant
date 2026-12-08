/**
 * An invented glossary (`.context/glossary.md`, "Public"), served as it is while its switch, the
 * `build_glossary` job, is on: the index, each entry's page, and the entries beside each story. Each
 * entry names the stories it is shown beside, and links the ongoing story that holds the most of them
 * once one holds enough (`timelineFor` in server/src/services/glossaryKeys.ts).
 *
 * @typedef {import('../../../shared/types').PublicGlossaryEntry} PublicGlossaryEntry
 * @typedef {import('../../../shared/types').PublicGlossaryList} PublicGlossaryList
 * @typedef {import('../../../shared/types').PublicGlossaryPage} PublicGlossaryPage
 * @typedef {{ id: string, slug: string | null, title: string | null, sourceTitle: string, titleLabel: string | null, datePublished: string | null }} GlossaryStory
 * @typedef {{ slug: string, title: string, lastEntryAt: string | null, entries: { slug: string }[] }} OverviewRef
 * @typedef {{ list: PublicGlossaryList, pages: PublicGlossaryPage[], byStory: Record<string, PublicGlossaryEntry[]> }} FixtureGlossary
 */

const DAY_MS = 86_400_000
/** An entry links an ongoing story that holds at least this many of its stories (`config.glossary.timelineMinStories`). */
const TIMELINE_MIN_STORIES = 3
/** Entries beside one story at most (`config.glossary.maxPerStory`). */
const MAX_PER_STORY = 3
/** Stories an entry's page lists, newest first (`config.glossary.pageStories`). */
const PAGE_STORIES = 20
const IPTC_TRAINED_ALGORITHMIC_MEDIA = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'

/**
 * The entries: headword, when it was checked (days ago), its sentences with the sources each cites,
 * its sources as [outlet, address, headline, days ago], and the stories it is shown beside, by title.
 * Every outlet is invented; every address is under a reserved example domain.
 * @type {{ slug: string, headword: string, checkedDaysAgo: number, sentences: [string, string[]][], sources: [string, string, string, number][], stories: string[] }[]}
 */
export const GLOSSARY_SPECS = [
  {
    slug: 'rolling-blackout',
    headword: 'Rolling blackout',
    checkedDaysAgo: 9,
    sentences: [
      ['A rolling blackout is a planned power cut that a grid operator moves from one area to another, so that no area is without power for long.', ['S1']],
      ['Operators use it when demand is higher than the power they can deliver, to keep the whole grid from failing.', ['S1', 'S2']],
    ],
    sources: [
      ['Energy Primer', 'https://primer.example.org/fixture/rolling-blackouts', 'What happens in a rolling blackout', 40],
      ['Utility Review', 'https://utility-review.example.com/fixture/load-shedding', 'Why grids cut power in turns', 120],
    ],
    stories: [
      'Record heat pushes a regional power grid into rolling blackouts',
      'First heatwave of the season strains the regional grid',
      'Utilities ask large users to cut power at peak hours',
    ],
  },
  {
    slug: 'grid-scale-battery-storage',
    headword: 'Grid-scale battery storage',
    checkedDaysAgo: 20,
    sentences: [
      ['Grid-scale battery storage is a bank of large batteries connected to the power grid that charges when power is plentiful and feeds it back when demand peaks.', ['S1']],
      ['It is often used to cover the evening hours, when solar output falls but demand is still high.', ['S2']],
      ['Most systems built so far can supply their full output for between one and four hours.', ['S1']],
    ],
    sources: [
      ['Energy Primer', 'https://primer.example.org/fixture/grid-batteries', 'How grid batteries work', 60],
      ['Grid Watch Weekly', 'https://gridwatch.example.org/fixture/evening-peak', 'Batteries and the evening peak', 30],
    ],
    stories: [
      'Solar and wind supply over half of a national grid’s power for a full year',
      'Sodium batteries enter mass production, easing pressure on lithium',
      'Regulator approves an emergency tender for grid batteries before the summer peak',
    ],
  },
  {
    slug: 'antimicrobial-resistance',
    headword: 'Antimicrobial resistance',
    checkedDaysAgo: 15,
    sentences: [
      ['Antimicrobial resistance is the ability of bacteria and other microbes to survive the drugs meant to kill them.', ['S1']],
      ['It develops as microbes are exposed to those drugs, and it makes common infections harder and more expensive to treat.', ['S1', 'S2']],
    ],
    sources: [
      ['Health Desk Daily', 'https://healthdesk.example.com/fixture/resistance-explained', 'Resistance, explained', 200],
      ['Field Epidemiology Review', 'https://fieldepi.example.org/fixture/resistance-costs', 'What resistant infections cost hospitals', 90],
    ],
    stories: [
      'The pipeline of new antibiotics thins as developers leave the market',
      'A second small antibiotic developer closes despite an approved drug',
      'Hospitals report more infections that resist last-line antibiotics',
    ],
  },
  {
    slug: 'dna-synthesis-screening',
    headword: 'DNA synthesis screening',
    checkedDaysAgo: 4,
    sentences: [
      ['DNA synthesis screening is the check a company that makes synthetic DNA runs on each order before it ships it.', ['S1']],
      ['The order is compared with a list of sequences from dangerous pathogens, and a match is reviewed by a person.', ['S1']],
    ],
    sources: [['Open Science Wire', 'https://openscience.example.net/fixture/synthesis-screening', 'How DNA orders are screened', 25]],
    stories: ['Gene synthesis companies agree on shared screening rules for DNA orders'],
  },
]

/**
 * The glossary built from the fixture stories its entries name, and the ongoing stories that may hold them.
 * @param {{ stories: GlossaryStory[], overviews: OverviewRef[], now: Date }} input
 * @returns {FixtureGlossary}
 */
export function buildGlossary({ stories, overviews, now }) {
  const byTitle = new Map(stories.map(s => [s.title, s]))
  const daysAgo = (/** @type {number} */ days) => new Date(now.getTime() - days * DAY_MS)
  const overviewOf = new Map(overviews.flatMap(o => o.entries.map(e => [e.slug, o])))

  const built = GLOSSARY_SPECS.map(spec => {
    const shownBeside = spec.stories
      .map(title => {
        const story = byTitle.get(title)
        if (!story?.slug || !story.datePublished) throw new Error(`the glossary entry ${spec.slug} names a story the fixtures do not have: ${title}`)
        return { ...story, slug: story.slug, datePublished: story.datePublished }
      })
      .sort((a, b) => b.datePublished.localeCompare(a.datePublished))
    // The ongoing story holding the most of its stories, from TIMELINE_MIN_STORIES on; a tie goes to the newer one
    /** @type {Map<OverviewRef, number>} */
    const held = new Map()
    for (const story of shownBeside) {
      const overview = overviewOf.get(story.slug)
      if (overview) held.set(overview, (held.get(overview) ?? 0) + 1)
    }
    const best = [...held.entries()]
      .filter(([, count]) => count >= TIMELINE_MIN_STORIES)
      .sort(([a, x], [b, y]) => y - x || (b.lastEntryAt ?? '').localeCompare(a.lastEntryAt ?? ''))[0]?.[0]
    /** @type {PublicGlossaryEntry} */
    const entry = {
      slug: spec.slug,
      headword: spec.headword,
      sentences: spec.sentences.map(([text, sourceIds]) => ({ text, sourceIds })),
      sources: spec.sources.map(([outlet, url, title, age], i) => ({ id: `S${i + 1}`, url, title, outlet, date: daysAgo(age).toISOString().slice(0, 10) })),
      checkedAt: daysAgo(spec.checkedDaysAgo).toISOString(),
      stories: shownBeside.length,
      timeline: best ? { slug: best.slug, title: best.title } : null,
    }
    /** @type {PublicGlossaryPage} */
    const page = {
      ...entry,
      storyList: shownBeside
        .slice(0, PAGE_STORIES)
        .map(s => ({ slug: s.slug, title: s.title ?? s.sourceTitle, titleLabel: s.titleLabel, datePublished: s.datePublished })),
      aiGenerated: { fields: ['headword', 'sentences', 'storyList'], models: ['fixture-model'], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
    }
    return { entry, page, storySlugs: shownBeside.map(s => s.slug) }
  })

  /** @type {Record<string, PublicGlossaryEntry[]>} */
  const byStory = {}
  for (const { entry, storySlugs } of built) for (const slug of storySlugs) (byStory[slug] ??= []).push(entry)
  for (const [slug, entries] of Object.entries(byStory)) {
    // Most widely shown first, at most MAX_PER_STORY
    byStory[slug] = entries.sort((a, b) => b.stories - a.stories || a.headword.localeCompare(b.headword)).slice(0, MAX_PER_STORY)
  }
  return {
    list: {
      on: true,
      entries: built
        .map(({ entry }) => ({ slug: entry.slug, headword: entry.headword, stories: entry.stories }))
        .sort((a, b) => a.headword.localeCompare(b.headword, 'en', { sensitivity: 'base' })),
    },
    pages: built.map(b => b.page),
    byStory,
  }
}
