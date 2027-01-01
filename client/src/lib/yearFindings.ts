/*
 * The year in review's findings section ("What the AI read to find them", `.context/public-website.md`,
 * "Year in review"): fixed numbers about what the AI looked at in a year and how much of it it
 * published. Static, not read from the API, and only for the years listed here (2026).
 *
 * 2026 source: the pm repo's `artifacts/voice/2026-12-28_voice/01_data-brief.md`, computed from the
 * 27 Nov 2026 export (articles with a first-pass rating, 1 May to 19 Nov 2026; independently recomputed
 * there). Change a number only together with that brief.
 */

/** One feed's yield: the share of its articles the AI published, in percent. */
export interface FeedYield {
  name: string
  percent: number
}

export interface YearFindings {
  /** The span the numbers cover, as the copy says it ("May to November 2026"). */
  period: string
  /** Articles the AI looked at (gave a first-pass rating). */
  articles: number
  feeds: number
  /** Share of those articles published on the site, in percent, and the same as "one in N". */
  publishedPercent: number
  publishedOneIn: number
  /** The lowest and highest monthly published share, and the median feed's, in percent. */
  monthlyRange: { min: number; max: number }
  medianFeedPercent: number
  /** The blind topic sample: its size, and the share of sports, entertainment, crime and party politics as "1 in N". */
  sampleSize: number
  offTopicOneIn: number
  /** The feeds the chart compares, any order (the chart sorts them). */
  feedYields: FeedYield[]
  /** The note under the chart, on the feed that yields least. */
  feedNote: string
  /** The rating a full read must reach for an article to be in the running for publication. */
  publishMinRating: number
  /**
   * A later finding about the good news, a headline and its sentence. Optional and not rendered yet: the
   * section shows it once it is set and the page renders it.
   */
  goodNews?: { heading: string; text: string }
}

const FINDINGS: Readonly<Record<number, YearFindings>> = {
  2026: {
    period: 'May to November 2026',
    articles: 80_213,
    feeds: 98,
    publishedPercent: 2.2,
    publishedOneIn: 45,
    monthlyRange: { min: 2.1, max: 2.6 },
    medianFeedPercent: 2.2,
    sampleSize: 1_200,
    offTopicOneIn: 3,
    feedYields: [
      { name: 'The Hindu', percent: 0.3 },
      { name: 'DER SPIEGEL (top stories)', percent: 0.9 },
      { name: 'Al Jazeera', percent: 2.0 },
      { name: 'Foreign Affairs', percent: 12.9 },
      { name: 'Health Policy Watch', percent: 14.5 },
      { name: 'UN Climate Change', percent: 28.8 },
    ],
    feedNote:
      "This doesn't make a national paper worse. The Hindu covers India's politics, courts and cities, which is its job. The AI's bar is global: every person counts the same, wherever they live.",
    publishMinRating: 5,
  },
}

/** The year's findings, or null for a year without them. */
export function findingsOf(year: number): YearFindings | null {
  return FINDINGS[year] ?? null
}

/** A share in percent as the page writes it: one decimal, "2.0%". */
export const percentText = (percent: number) => `${percent.toFixed(1)}%`
