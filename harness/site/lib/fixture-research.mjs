/**
 * Invented research for a few fixture stories (`.context/story-research.md`, "Reader format"): the
 * researched version the story page cites (`research`), and the `sources` field the story's cards
 * show (server/src/services/storySources.ts: the outside outlets besides the original, each once,
 * served only from two on). Served as production serves them today: no Background and no Updates,
 * which only research passes write, and their job is switched off.
 *
 * @typedef {import('../../../shared/types').ResearchedStory} ResearchedStory
 * @typedef {import('../../../shared/types').ResearchedSource} ResearchedSource
 * @typedef {import('../../../shared/types').ResearchedCitedText} ResearchedCitedText
 * @typedef {import('../../../shared/types').PublicStorySources} PublicStorySources
 * @typedef {NonNullable<ResearchedSource['kind']>} SourceKind
 * @typedef {{ slug: string, sourceUrl: string, sourceTitle: string, datePublished: string | null, summary: string | null,
 *   relevanceReasons: string | null, antifactors: string | null, quote: string | null, feed: { title: string, displayTitle: string | null } }} ResearchableStory
 */

/** Readers see a story's outside sources only from this many on (`MIN_EXTRA_SOURCES`). */
const MIN_EXTRA_SOURCES = 2

/**
 * The researched stories, by title, with the outside sources research cited, as [outlet, host,
 * headline, kind]. Every outlet is invented; every host is under a reserved example domain. Two,
 * four and nine outlets: the cards' two looks (all icons; icons with "+N other sources").
 * @type {{ title: string, sources: [string, string, string, SourceKind][] }[]}
 */
export const RESEARCH_SPECS = [
  {
    title: 'Solar and wind supply over half of a national grid’s power for a full year',
    sources: [
      ['Grid Watch Weekly', 'gridwatch.example.org', 'Renewables pass half of the year’s electricity', 'analysis'],
      ['Energy Ledger', 'energyledger.example.com', 'A record year for wind and solar power', 'news-report'],
      ['Power Statistics Office', 'powerstats.example.net', 'Annual electricity generation by source', 'official-body'],
      ['Coastal Herald', 'coastalherald.example.org', 'Batteries carry the grid through still evenings', 'news-report'],
    ],
  },
  {
    title: 'Record heat pushes a regional power grid into rolling blackouts',
    sources: [
      ['Valley Dispatch', 'valleydispatch.example.com', 'Three days of power cuts as temperatures pass 45°C', 'news-report'],
      ['Grid Watch Weekly', 'gridwatch.example.org', 'Why the regional grid ran out of headroom', 'analysis'],
    ],
  },
  {
    title: 'Low-cost malaria vaccine reaches a million children in its first year',
    sources: [
      ['Health Desk Daily', 'healthdesk.example.com', 'Malaria vaccine passes one million children', 'news-report'],
      ['Tropical Medicine Notes', 'tropmed-notes.example.org', 'What the first year of the rollout shows', 'analysis'],
      ['Open Clinic Report', 'openclinic.example.net', 'Fewer severe malaria cases at district clinics', 'news-report'],
      ['Riverside Tribune', 'riversidetribune.example.com', 'Families queue for the new vaccine', 'news-report'],
      ['Vaccine Access Monitor', 'vaccineaccess.example.org', 'Supply outlook for the malaria vaccine', 'official-body'],
      ['Global Health Ledger', 'healthledger.example.net', 'A few dollars a dose: the cost of the rollout', 'analysis'],
      ['Morning Bulletin', 'morningbulletin.example.com', 'Vaccine reaches remote districts', 'news-report'],
      ['Field Epidemiology Review', 'fieldepi.example.org', 'Early results from the vaccine rollout', 'analysis'],
      ['Community Health Wire', 'communityhealth.example.net', 'Health workers on the first year of vaccinations', 'news-report'],
    ],
  },
]

/** The host of an address, without `www.`; null for one that is not http(s) (`hostOf` in researchedStory.ts). */
function hostOf(/** @type {string} */ url) {
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.hostname.replace(/^www\./, '') : null
  } catch {
    return null
  }
}

/** The points of a stored list ("- Scale: …" per line). */
const points = (/** @type {string | null} */ text) =>
  (text ?? '')
    .split('\n')
    .map(line => line.replace(/^-\s*/, '').trim())
    .filter(Boolean)

/** A summary's sentences: one paragraph each. */
const sentencesOf = (/** @type {string | null} */ text) => (text ?? '').split(/(?<=\.)\s+/).filter(Boolean)

/**
 * A researched story's version and its cards' `sources` field: the original article as `S0`, then
 * the spec's sources. Each paragraph cites the original and one other source, each point of Why
 * This Matters one other source; the caveats only judge, so they cite nothing.
 * @param {ResearchableStory} story
 * @param {{ sources: [string, string, string, SourceKind][] }} spec
 * @returns {{ research: ResearchedStory, sources: PublicStorySources | null }}
 */
export function researchFor(story, spec) {
  const day = story.datePublished ? story.datePublished.slice(0, 10) : null
  /** @type {ResearchedSource[]} */
  const others = spec.sources.map(([outlet, host, title, kind], i) => ({
    id: `S${i + 1}`,
    origin: 'source',
    outlet,
    host,
    url: `https://${host}/fixture/${story.slug}`,
    title,
    date: day,
    country: null,
    kind,
    storyId: null,
    slug: null,
  }))
  /** @type {ResearchedSource} */
  const original = {
    id: 'S0',
    origin: 'original',
    outlet: story.feed.displayTitle ?? story.feed.title,
    host: hostOf(story.sourceUrl),
    url: story.sourceUrl,
    title: story.sourceTitle,
    date: day,
    country: null,
    kind: 'news-report',
    storyId: null,
    slug: null,
  }
  // The source's own words for each citation: here the passage itself, as an invented source would put it
  const cite = (/** @type {string} */ text, /** @type {string[]} */ ids) => ({ text, citations: ids.map(sourceId => ({ sourceId, sentence: text })) })
  const other = (/** @type {number} */ i) => others[i % others.length]?.id ?? 'S0'
  return {
    research: {
      paragraphs: sentencesOf(story.summary).map((text, i) => ({ sentences: [cite(text, ['S0', other(i)])] })),
      whyThisMatters: points(story.relevanceReasons).map((text, i) => cite(text, [other(i + 1)])),
      caveats: points(story.antifactors).map(text => cite(text, [])),
      quoteSourceId: story.quote ? 'S0' : null,
      sources: [original, ...others],
    },
    sources: others.length >= MIN_EXTRA_SOURCES ? { count: others.length, outlets: others.map(s => ({ name: s.outlet, host: s.host, url: s.url })) } : null,
  }
}
