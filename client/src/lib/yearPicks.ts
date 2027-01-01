/*
 * The year in review's fixed list of stories (`.context/public-website.md`, "Year in review"). An AI
 * selected them to the owner's criteria below, then the owner reviewed and changed the selection: for a
 * year listed here the page shows exactly these stories, in this order, and no rule chooses any of them;
 * every other year is chosen by the rule in lib/yearInReview.ts.
 *
 * The bar (the owner, 2026-12-31): a story must affect a very large number of people (hundreds of
 * millions, whole regions or humanity) in a significant way (lives, health, livelihoods, rights,
 * long-term risk). Concrete events, findings and decisions come before warnings, statements and
 * proposals; no two stories on one event. Each area holds good news too, about two stories that meet
 * the same bar (the owner, 2026-12-31). A good-news pick reports something that happened or was found
 * that year, from news reporting or a primary source, not an opinion piece (the owner, 2027-01-01).
 * A month with no story that meets the bar has no pick. The
 * picks, with the reason for each and the stories turned down: `DOCS/2026-12-31_year-picks.md`.
 *
 * Stories are named by slug, since a story's address never changes. A pick that is no longer published
 * is skipped where it stood; one named twice shows once, where the page first shows it. These are this
 * site's stories: a fork of the engine deletes the entry (its year then follows the rule).
 */

export interface YearPicks {
  /** The story of the year. */
  top: string
  /** The good news, in order; shown right after the story of the year. */
  goodNews: string[]
  /** A story a month, in calendar order: each is shown under the month it was published in (UTC). */
  months: string[]
  /** Each issue area's stories by the area's slug, the lead first. */
  areas: Record<string, string[]>
}

const YEAR_PICKS: Record<number, YearPicks> = {
  2026: {
    top: 'scientists-find-higher-risk-of-major-ocean-shutdown',
    goodNews: [
      'renewables-surpass-coal-worldwide-in-historic-shift',
      'fda-clears-40-shot-to-prevent-hiv',
      '25-african-countries-introduce-new-malaria-vaccine-early-cuts-seen',
      'india-s-rate-fell-90-from-2011-to-2023',
      'china-s-co2-output-fell-3-1-in-one-quarter',
      'brazil-s-amazon-clearing-hit-a-record-low-in-2026',
    ],
    months: [
      'global-health-governance-us-notification-to-withdraw-from-who-could-weaken',
      'us-and-russia-lose-treaty-limits-on-warheads',
      'us-israel-strikes-trigger-historic-fuel-disruption-through-hormuz',
      'five-donors-cause-23-fall-in-2025-aid-funding',
      'google-says-ai-helped-create-a-previously-unknown-vulnerability',
      'white-house-shortens-deadline-for-federal-encryption-transition',
      'openai-models-escaped-test-and-accessed-hugging-face-systems',
      'world-adds-third-terawatt-as-developing-nations-lead',
      'scientists-warn-seven-key-earth-limits-have-been-crossed',
      '1-2-billion-face-overlapping-hardship',
      'un-climate-summit-ends-without-deal-after-governments-reject-draft',
      'november-marks-first-month-above-2-c-over-preindustrial-levels',
    ],
    areas: {
      'human-development': [
        'un-warns-13-countries-face-worsening-famine-risk',
        'ilo-adopts-first-global-treaty-for-platform-workers',
        'nearly-half-of-world-s-farmers-sickened-each-year',
        '273-million-children-remain-out-of-school-worldwide',
        'universal-coverage-stalls-pushing-millions-into-poverty',
        'indian-states-advance-one-third-seat-quota-for-women',
      ],
      'planet-climate': [
        'half-the-world-s-children-face-three-overlapping-threats',
        'high-seas-governance-un-bbnj-treaty-enters-into-force-creating-binding-rules',
        'heat-killed-710-000-people-in-2023',
        'global-water-bankruptcy-chronic-scarcity-and-irreversible-freshwater-ecosystem',
        'record-el-nino-threatens-crops-and-food-security',
        'eu-begins-applying-rules-for-deforestation-free-goods',
      ],
      'existential-threats': [
        'who-warns-resistance-could-cause-39-million-deaths-by-2050',
        '124-countries-back-new-global-health-rules',
        'ebola-control-falters-in-congo-as-deaths-exceed-6-400',
        'un-and-red-cross-seek-binding-rules-after-ai-strike',
        'us-and-china-open-direct-channel-to-flag-runaway-systems',
        'who-estimates-634-000-malaria-deaths-in-2025',
      ],
      'science-technology': [
        'gsk-s-drug-yields-functional-cures-for-1-in-5-patients',
        'electric-vehicles-and-renewable-storage-get-cheaper',
        'ai-adds-30-hours-warning-for-hurricanes',
        'amazon-rainfall-feedbacks-study-links-52-72-of-southern-basin-drying-to',
        'anthropic-ai-found-10-000-bugs-in-old-software',
      ],
    },
  },
}

/** The year's picked stories, or null for a year the rule chooses. */
export function picksOf(year: number): YearPicks | null {
  return YEAR_PICKS[year] ?? null
}

/** Every slug the picks name, each once, in the page's order: the story of the year, the good news, the months, the areas. */
export function pickedSlugs(picks: YearPicks): string[] {
  return [...new Set([picks.top, ...picks.goodNews, ...picks.months, ...Object.values(picks.areas).flat()])]
}
