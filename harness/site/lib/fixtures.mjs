/**
 * Invented data the fixture API answers with: issues, stories (a few researched), ongoing stories,
 * a glossary, newsletter issues, podcast episodes and sources. Every story, publisher and quote is
 * made up; no real person appears. Shapes follow what the server's public routes return
 * (server/src/routes/public/), typed against the shared types and the client's own API types, so
 * `test/fixtures-types.test.mjs` fails when they drift. Where a server-side gate decides what readers
 * get, the shape is the one production serves today: story context, Updates and "Where this stands"
 * are off (no boxes, no Updates, no stands), Actually Uplifting's show is closed, ongoing stories are
 * on, and the glossary is served as it is with its switch on (lib/fixture-glossary.mjs).
 *
 * The visible AI wording (newsletter label, podcast lines) comes from the server's copy module
 * rather than a copy of it, and a story page's timeline rows from the server's own choice
 * (`product`, lib/product.mjs), so the pages show what production would.
 *
 * Dates are relative to the run's start, so "2 days ago" reads the same in every run.
 *
 * @typedef {import('../../../shared/types').PublicStory} PublicStory
 * @typedef {import('../../../shared/types').PublicStoryDetail} PublicStoryDetail
 * @typedef {import('../../../shared/types').PublicStoryIssue} PublicStoryIssue
 * @typedef {import('../../../shared/types').EmotionTag} EmotionTag
 * @typedef {import('../../../shared/types').HomepageOngoing} HomepageOngoing
 * @typedef {import('../../../shared/types').StoryContextView} StoryContextView
 * @typedef {import('../../../shared/types').PublicNewsletterIssue} PublicNewsletterIssue
 * @typedef {import('../../../shared/types').PublicNewsletterIssueSummary} PublicNewsletterIssueSummary
 * @typedef {import('../../../shared/types').PublicPodcastResponse} PublicPodcastResponse
 * @typedef {import('../../../shared/types').PublicPodcastEpisode} PublicPodcastEpisode
 * @typedef {import('../../../shared/types').PublicPodcastEpisodeDetail} PublicPodcastEpisodeDetail
 * @typedef {import('../../../client/src/lib/api').PublicIssue} PublicIssue
 * @typedef {import('../../../client/src/lib/api').HomepageData} HomepageData
 *
 * The product values the fixtures use (`loadProduct` in lib/product.mjs).
 * @typedef {{ copy: typeof import('../../../server/src/lib/aiLabelCopy.ts'), compactTimeline: import('./fixture-overviews.mjs').CompactTimeline }} FixtureProduct
 *
 * @typedef {{ fields: string[], model: string, digitalSourceType: string }} AiMarker
 * A story as the public API lists it (PUBLIC_STORY_SELECT in server/src/services/storySelect.ts, with
 * `sources` and `overview` as `withPublicFields` serves them), with the AI marker every public story
 * carries (server/src/lib/aiProvenance.ts).
 * @typedef {Pick<PublicStory,
 *   'id' | 'slug' | 'sourceUrl' | 'sourceTitle' | 'title' | 'titleLabel' | 'dateCrawled' | 'datePublished' | 'status' |
 *   'relevancePre' | 'relevance' | 'emotionTag' | 'summary' | 'quote' | 'quoteAttribution' | 'marketingBlurb' |
 *   'relevanceReasons' | 'relevanceSummary' | 'antifactors' | 'issue' | 'feed'>
 *   & { overview: NonNullable<PublicStory['overview']> | null, sources: NonNullable<PublicStory['sources']> | null, aiGenerated: AiMarker }} FixtureStory
 * A story as `GET /api/stories/:slug` serves it: with its researched version, if any, and its Updates.
 * @typedef {FixtureStory & Pick<PublicStoryDetail, 'research' | 'researched'> & { updates: NonNullable<PublicStoryDetail['updates']> }} FixtureStoryDetail
 *
 * @typedef {{ [K in keyof HomepageData['storiesByIssue'][string]]: FixtureStory[] }} EmotionBuckets
 * @typedef {{ issues: PublicIssue[], storiesByIssue: Record<string, EmotionBuckets>, ongoing: HomepageOngoing[] }} FixtureHomepage
 * @typedef {{ byRegion: Record<string, string[]>, byIssue: Record<string, string[]>, totalCount: number }} FixtureSources
 */
import { buildGlossary } from './fixture-glossary.mjs'
import { buildOverviews } from './fixture-overviews.mjs'
import { RESEARCH_SPECS, researchFor } from './fixture-research.mjs'

const IPTC_TRAINED_ALGORITHMIC_MEDIA = 'http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia'
const AI_STORY_FIELDS = ['title', 'titleLabel', 'summary', 'quote', 'quoteAttribution', 'marketingBlurb', 'relevanceReasons', 'relevanceSummary', 'antifactors']
/** The newest stories of each emotion bucket the homepage gets per issue (`STORIES_PER_BUCKET` in server/src/services/homepage.ts). */
const STORIES_PER_BUCKET = 7

/** The site's real issue slugs, in homepage order (client/src/pages/HomePage.tsx). */
const ISSUE_SPECS = [
  {
    slug: 'human-development',
    name: 'Human Development',
    children: [
      ['health-medicine', 'Health & Medicine'],
      ['education', 'Education'],
    ],
  },
  {
    slug: 'planet-climate',
    name: 'Planet & Climate',
    children: [
      ['energy', 'Energy'],
      ['ecosystems', 'Ecosystems'],
    ],
  },
  {
    slug: 'existential-threats',
    name: 'Existential Threats',
    children: [
      ['biosecurity', 'Biosecurity'],
      ['emerging-technology-risk', 'Emerging Technology Risk'],
    ],
  },
  {
    slug: 'science-technology',
    name: 'Science & Technology',
    children: [
      ['medical-research', 'Medical Research'],
      ['open-science', 'Open Science'],
    ],
  },
]

/**
 * Invented publishers.
 * @type {{ id: string, title: string, displayTitle: string | null, issueSlug: string, region: string }[]}
 */
const FEEDS = [
  { id: 'fixture-feed-1', title: 'Harbor Ledger', displayTitle: null, issueSlug: 'human-development', region: 'Global' },
  { id: 'fixture-feed-2', title: 'Meridian Review', displayTitle: null, issueSlug: 'human-development', region: 'Sub-Saharan Africa' },
  { id: 'fixture-feed-3', title: 'Daily Lantern — World', displayTitle: 'Daily Lantern', issueSlug: 'planet-climate', region: 'Western Europe' },
  { id: 'fixture-feed-4', title: 'Northfield Courier', displayTitle: null, issueSlug: 'planet-climate', region: 'North America' },
  { id: 'fixture-feed-5', title: 'Civic Monitor', displayTitle: null, issueSlug: 'existential-threats', region: 'Global' },
  { id: 'fixture-feed-6', title: 'Coastline Times', displayTitle: null, issueSlug: 'existential-threats', region: 'South & Southeast Asia' },
  { id: 'fixture-feed-7', title: 'Open Science Wire', displayTitle: null, issueSlug: 'science-technology', region: 'Global' },
  { id: 'fixture-feed-8', title: 'Plainview Gazette', displayTitle: null, issueSlug: 'science-technology', region: 'Latin America' },
]

/**
 * The stories: [issue slug, child slug or null, feed id, emotion, relevance, hours ago, label,
 * title, original headline, summary, quote, quote attribution, blurb, reasons, antifactors, verdict].
 * @type {[string, string | null, string, EmotionTag, number, number, string, string, string, string, string | null, string | null, string, string[], string[], string][]}
 */
const STORY_SPECS = [
  [
    'human-development',
    'health-medicine',
    'fixture-feed-1',
    'uplifting',
    8,
    6,
    'Maternal health',
    'Midwife training cuts maternal deaths by a third across rural clinics',
    'Rural clinics report sharp fall in maternal deaths',
    'A three-year program that trained midwives in remote clinics coincided with a one-third drop in maternal deaths, according to a regional health survey. The training focused on bleeding after birth, the most common cause of death. Health officials plan to extend it to neighboring districts next year.',
    'Most of these deaths were preventable with skills we could teach in weeks.',
    'A program coordinator, quoted in the survey report',
    'A cheap training program, a one-third drop in maternal deaths.',
    [
      'Scale: Maternal deaths remain a leading cause of death for women in low-income regions.',
      'Evidence: The decline is measured across three years of survey data.',
      'Replicability: The training is cheap and other health systems can copy it.',
    ],
    ['Attribution: The survey cannot fully separate the training from other changes made at the same time.', 'Coverage: The results come from one region.'],
    'A large, measured drop in preventable deaths from a low-cost program.',
  ],
  [
    'human-development',
    'education',
    'fixture-feed-2',
    'uplifting',
    7,
    20,
    'School meals',
    'Free school lunches lift attendance in a pilot across 200 schools',
    'Lunch pilot keeps more children in class',
    'Attendance rose by eight percentage points in schools that served a free daily lunch, an evaluation of a two-year pilot found. The gains were largest among girls in their last years of primary school. The education ministry is weighing whether to fund the meals nationwide.',
    'Children come for the meal and stay for the lessons.',
    'A head teacher at one of the pilot schools',
    'One meal a day, eight points more attendance.',
    [
      'Scale: Hundreds of thousands of children could be covered if the program expands.',
      'Evidence: The pilot compared participating schools with similar schools nearby.',
    ],
    ['Cost: The national budget for the expansion is not yet agreed.'],
    'A tested, scalable way to keep children in school.',
  ],
  [
    'human-development',
    null,
    'fixture-feed-1',
    'calm',
    6,
    30,
    'Literacy',
    'Adult reading skills unchanged over a decade, national survey finds',
    'Survey shows no change in adult literacy',
    'A national survey repeated every five years found adult reading skills at the same level as ten years ago. Younger adults scored slightly higher, older adults slightly lower. The researchers call for more evening classes in rural areas.',
    null,
    null,
    'Ten years, no change in how well adults read.',
    [
      'Breadth: Reading skills shape employment and health across a whole population.',
      'Method: The survey uses the same test each round, so the results are comparable.',
    ],
    ['Novelty: A flat trend changes little in the short term.'],
    'Steady numbers on a basic skill that affects many lives.',
  ],
  [
    'human-development',
    'health-medicine',
    'fixture-feed-2',
    'frustrating',
    7,
    44,
    'Health funding',
    'Vaccine shipments stall as a funding gap leaves clinics short',
    'Clinics run low on vaccines after donor shortfall',
    'Several hundred clinics report running out of routine childhood vaccines after a funding gap delayed two shipments. Health workers say parents who are turned away often do not return. The donors involved expect the gap to close within three months.',
    'Every week without stock is a week of children we will not see again.',
    'A district nurse',
    'Empty fridges where vaccines should be.',
    ['Scale: Routine vaccines prevent several of the most common childhood deaths.', 'Urgency: The shortfall is happening now.'],
    ['Duration: The gap is expected to be temporary.'],
    'A short funding gap with lasting effects on child health.',
  ],
  [
    'human-development',
    null,
    'fixture-feed-1',
    'scary',
    8,
    60,
    'Outbreak',
    'Cholera cases rise in flood-hit districts as water systems fail',
    'Cholera spreads after floods damage water supply',
    'Health authorities recorded a sharp rise in cholera cases in districts where floods damaged pumping stations. Emergency teams are distributing water purification tablets and setting up treatment centers. Officials warn that more rain is forecast.',
    null,
    null,
    'Floods broke the water systems; cholera followed.',
    ['Severity: Cholera can kill within hours without treatment.', 'Spread: Damaged water systems put large populations at risk.'],
    ['Response: Treatment is cheap and effective when it arrives in time.'],
    'A fast-moving health emergency after a disaster.',
  ],
  [
    'planet-climate',
    'energy',
    'fixture-feed-3',
    'uplifting',
    8,
    4,
    'Renewables',
    'Solar and wind supply over half of a national grid’s power for a full year',
    'Renewables pass the halfway mark on the grid',
    'For the first time, solar and wind together produced more than half of a national grid’s electricity over a full calendar year. Coal use fell to its lowest level on record. Grid operators credit new battery storage for smoothing supply on still evenings.',
    'The question is no longer whether renewables can carry the grid, but how fast.',
    'A grid operator’s annual report',
    'More than half the grid, a whole year long.',
    ['Scale: Electricity is one of the largest sources of emissions.', 'Durability: A full year of data rules out a lucky season.'],
    ['Context: One country’s grid may not translate directly to others.'],
    'A durable milestone in cutting power-sector emissions.',
  ],
  [
    'planet-climate',
    'ecosystems',
    'fixture-feed-4',
    'uplifting',
    6,
    26,
    'Reforestation',
    'Replanted mangroves bring fish back to coastal villages',
    'Fish return after mangrove replanting',
    'Ten years after villagers replanted mangroves along a stretch of coast, fish catches have nearly doubled, a university study found. The forests also reduced storm damage to nearby homes. Neighboring communities have asked for seedlings.',
    null,
    null,
    'Mangroves back, fish back.',
    [
      'Co-benefits: The project helps livelihoods, storm protection and carbon storage at once.',
      'Evidence: The study measured catches before and after replanting.',
    ],
    ['Scale: The project covers one stretch of coast.'],
    'A local restoration effort with measured benefits.',
  ],
  [
    'planet-climate',
    null,
    'fixture-feed-3',
    'calm',
    5,
    50,
    'Emissions data',
    'Revised inventory shows industrial emissions flat for a third year',
    'Industrial emissions hold steady',
    'An updated national emissions inventory shows industrial emissions unchanged for the third year in a row. Higher output was offset by efficiency gains in cement and steel. The agency will publish sector-by-sector detail next month.',
    null,
    null,
    'Industry’s emissions, flat again.',
    ['Measurement: Reliable inventories are the basis for every climate policy.'],
    ['Novelty: A flat trend is neither a breakthrough nor a setback.'],
    'Useful data on a large source of emissions.',
  ],
  [
    'planet-climate',
    null,
    'fixture-feed-4',
    'frustrating',
    7,
    70,
    'Climate finance',
    'Adaptation pledges fall short of the sums promised two years ago',
    'Climate adaptation funding lags promises',
    'Money delivered for climate adaptation is less than half of what wealthy countries pledged two years ago, a review by an independent panel found. The shortfall is largest for flood defenses and drought-resistant farming. The panel calls for a public tracker of payments.',
    'Promises do not build sea walls.',
    'The independent review panel',
    'Pledged, then half delivered.',
    [
      'Scale: Adaptation funding protects millions of people from climate impacts.',
      'Accountability: The gap between pledges and payments affects trust in future agreements.',
    ],
    ['Measurement: Counting methods differ between donors.'],
    'A wide gap between pledges and money paid out.',
  ],
  [
    'planet-climate',
    'energy',
    'fixture-feed-3',
    'scary',
    9,
    12,
    'Heat',
    'Record heat pushes a regional power grid into rolling blackouts',
    'Heatwave forces power cuts',
    'Temperatures above 45°C pushed electricity demand past what a regional grid could supply, forcing rolling blackouts for three days. Hospitals ran on backup generators. Forecasters expect heatwaves of this kind to become more frequent.',
    null,
    null,
    'Too hot for the grid to keep up.',
    ['Severity: Extreme heat without power is dangerous for the old and the sick.', 'Trend: Such heatwaves are becoming more common.'],
    ['Duration: Power returned after three days.'],
    'A warning of how heat and fragile grids combine.',
  ],
  [
    'existential-threats',
    'biosecurity',
    'fixture-feed-5',
    'uplifting',
    7,
    16,
    'Biosecurity',
    'Gene synthesis companies agree on shared screening rules for DNA orders',
    'DNA providers adopt common screening standard',
    'A group of companies that make synthetic DNA agreed to screen every order against a shared list of dangerous sequences. Orders that match will be reviewed by a person before shipping. The rules take effect next quarter.',
    'A shared list makes it much harder to shop around.',
    'An industry consortium statement',
    'One screening list for the whole industry.',
    ['Prevention: Screening closes one route to misuse of biotechnology.', 'Coordination: A shared standard avoids gaps between companies.'],
    ['Enforcement: The agreement is voluntary.'],
    'A practical step against a low-probability, high-impact risk.',
  ],
  [
    'existential-threats',
    null,
    'fixture-feed-6',
    'calm',
    6,
    40,
    'Arms control',
    'Arms control talks resume with a narrow agenda on missile launch notices',
    'Arms talks restart after two-year pause',
    'Delegations met for the first time in two years to discuss notifying each other before missile tests. No agreement was reached, but both sides agreed to meet again. Analysts call the agenda modest but useful.',
    null,
    null,
    'Talks restart, small steps first.',
    ['Risk: Misread missile tests are a known path to escalation.'],
    ['Outcome: No agreement yet.'],
    'Modest progress on reducing the risk of miscalculation.',
  ],
  [
    'existential-threats',
    'emerging-technology-risk',
    'fixture-feed-5',
    'frustrating',
    8,
    55,
    'AI safety',
    'Safety testing of new AI models stays voluntary as rules stall',
    'AI testing rules delayed again',
    'A proposal to require safety testing before powerful AI models are released was delayed for a second time. Developers continue to test on a voluntary basis, with different methods. Researchers warn that results cannot be compared.',
    'Without shared tests, every lab grades its own homework.',
    'An AI evaluation researcher',
    'Testing stays optional.',
    ['Stakes: Widely used AI systems can cause harm at scale.', 'Governance: Comparable testing is a basis for oversight.'],
    ['Progress: Voluntary testing does happen.'],
    'A stalled effort on a fast-moving risk.',
  ],
  [
    'existential-threats',
    'biosecurity',
    'fixture-feed-6',
    'scary',
    9,
    8,
    'Pandemic risk',
    'Bird flu found in a new mammal species, raising surveillance concerns',
    'Avian flu detected in another mammal',
    'Veterinary authorities confirmed avian influenza in a mammal species not previously known to carry it. There is no sign of spread to humans. Scientists are sequencing samples to check for mutations that would make human infection easier.',
    null,
    null,
    'Another species, another chance to adapt.',
    ['Severity: A flu adapted to humans could cause a pandemic.', 'Signal: Spread into new mammals is a warning sign.'],
    ['Evidence: No human cases have been linked to this finding.'],
    'An early warning worth close monitoring.',
  ],
  [
    'existential-threats',
    null,
    'fixture-feed-5',
    'uplifting',
    6,
    80,
    'Planetary defense',
    'Sky survey has now mapped most large near-Earth asteroids',
    'Telescope survey charts large asteroids',
    'A sky survey has catalogued an estimated two-thirds of near-Earth asteroids larger than 140 meters. None of the objects found poses a risk this century. The survey team expects to reach 90 percent within a decade.',
    null,
    null,
    'Most of the big ones, found and harmless.',
    ['Prevention: Finding asteroids early is what makes deflection possible.'],
    ['Probability: Impacts of this size are very rare.'],
    'Steady progress on a rare but severe risk.',
  ],
  [
    'science-technology',
    'medical-research',
    'fixture-feed-7',
    'uplifting',
    8,
    10,
    'Malaria',
    'Low-cost malaria vaccine reaches a million children in its first year',
    'Malaria vaccine rollout hits one million',
    'A malaria vaccine priced at a few dollars a dose reached one million children in its first year of rollout. Early data from health centers show fewer severe cases among vaccinated children. Supply is expected to triple next year.',
    'This is the first year we have had something new to offer every family.',
    'A regional immunization manager',
    'A million children, a few dollars a dose.',
    ['Scale: Malaria kills hundreds of thousands of children each year.', 'Cost: A cheap vaccine can reach the poorest areas.'],
    ['Evidence: The early data are not yet from a controlled study.'],
    'A cheap tool against one of the deadliest diseases for children.',
  ],
  [
    'science-technology',
    'open-science',
    'fixture-feed-8',
    'calm',
    6,
    36,
    'Open data',
    'Research funders require open access to publicly funded studies',
    'Funders mandate open access',
    'A group of public research funders will require that studies they pay for be free to read on publication. The rule applies to grants awarded from next year. Publishers will be paid a fixed fee per article.',
    null,
    null,
    'Paid for by the public, free for the public.',
    ['Access: Free access helps researchers in poorer countries.'],
    ['Impact: The effect on research quality is indirect.'],
    'A structural change in who can read research.',
  ],
  [
    'science-technology',
    null,
    'fixture-feed-7',
    'uplifting',
    7,
    65,
    'Batteries',
    'Sodium batteries enter mass production, easing pressure on lithium',
    'Sodium-ion cells go into volume production',
    'A battery maker began mass production of sodium-ion cells, which use abundant materials instead of lithium. The cells store less energy by weight but cost less and work better in the cold. The first customers are grid storage projects.',
    null,
    null,
    'Batteries from salt, not scarce metals.',
    ['Supply: Cheaper storage speeds the switch to renewable power.'],
    ['Performance: Sodium cells are heavier for the same energy.'],
    'A material shift that could make storage cheaper.',
  ],
  [
    'science-technology',
    'medical-research',
    'fixture-feed-8',
    'frustrating',
    6,
    90,
    'Antibiotics',
    'The pipeline of new antibiotics thins as developers leave the market',
    'Fewer new antibiotics in development',
    'The number of antibiotics in clinical trials fell for the third year in a row, a review of drug pipelines found. Several small developers closed after their drugs earned too little to cover costs. Health agencies are discussing paying developers up front.',
    'We are running out of options faster than we are finding them.',
    'An infectious disease specialist',
    'Fewer new drugs as resistance grows.',
    ['Scale: Drug-resistant infections already cause many deaths each year.', 'Trend: The decline has lasted three years.'],
    ['Response: New payment models are being discussed.'],
    'A worrying trend for a growing health threat.',
  ],
  [
    'science-technology',
    null,
    'fixture-feed-7',
    'scary',
    7,
    28,
    'Cybersecurity',
    'Ransomware attack shuts hospital systems for a week',
    'Hospital network hit by ransomware',
    'A ransomware attack forced a hospital network to switch to paper records for a week. Planned operations were postponed and ambulances diverted to other hospitals. Investigators have not said who was behind it.',
    null,
    null,
    'A week on paper after an attack.',
    ['Severity: Attacks on hospitals put patients at direct risk.'],
    ['Scope: One hospital network was affected.'],
    'A reminder of how vulnerable critical services are.',
  ],
  // Older stories the ongoing stories hold (lib/fixture-overviews.mjs); older than what the homepage shows of their sections
  [
    'planet-climate',
    'energy',
    'fixture-feed-4',
    'frustrating',
    6,
    960,
    'Grid outlook',
    'Grid operator warns of a summer power shortfall as demand forecasts rise',
    'Operator flags summer supply gap',
    'The operator of a regional power grid warned that supply could fall short of demand on the hottest days of the coming summer. Air conditioning and new data centers are pushing peak demand up faster than new power plants and storage are being built. The operator asked the energy regulator for emergency measures.',
    'We can see the gap coming, and we would rather close it now than ration power in July.',
    'The grid operator’s seasonal outlook',
    'A warning months before the heat.',
    ['Scale: Millions of homes, hospitals and businesses depend on the grid.', 'Foresight: The warning leaves months to act before the peak.'],
    ['Uncertainty: The shortfall depends on how hot the summer turns out.'],
    'An early warning of strain on a critical system.',
  ],
  [
    'planet-climate',
    'energy',
    'fixture-feed-3',
    'calm',
    6,
    624,
    'Battery tender',
    'Regulator approves an emergency tender for grid batteries before the summer peak',
    'Emergency battery tender approved',
    'The energy regulator approved a fast-track tender for large batteries that can feed power into the regional grid on summer evenings. Winning bids must be connected within ten weeks. The regulator expects the batteries to cover about a third of the forecast shortfall.',
    null,
    null,
    'Batteries ordered in a hurry.',
    ['Response: The tender targets the evening peak the operator warned about.', 'Speed: Batteries can be installed faster than new power plants.'],
    ['Coverage: The batteries close only part of the forecast gap.'],
    'A quick, partial answer to a known risk.',
  ],
  [
    'planet-climate',
    'energy',
    'fixture-feed-4',
    'scary',
    8,
    288,
    'Heatwave',
    'First heatwave of the season strains the regional grid',
    'Grid strained as heatwave arrives',
    'The first heatwave of the summer pushed electricity demand to a record on the regional grid. The operator called on reserve plants and imported power from neighboring grids to avoid cuts. Forecasters expect several more weeks of high temperatures.',
    'Every reserve we have was running by six in the evening.',
    'A grid control room supervisor',
    'A record peak, and no room left.',
    ['Severity: A grid without reserves cannot absorb a plant failure.', 'Trend: The heat is forecast to last for weeks.'],
    ['Outcome: No power cuts were needed this time.'],
    'A narrow escape that shows how thin the margins are.',
  ],
  [
    'planet-climate',
    'energy',
    'fixture-feed-3',
    'calm',
    5,
    120,
    'Demand response',
    'Utilities ask large users to cut power at peak hours',
    'Big power users asked to cut back at peak',
    'Utilities asked factories, cold stores and office buildings to reduce their electricity use between five and nine in the evening. Companies that take part are paid for each hour they cut. Several large users have signed up so far.',
    null,
    null,
    'Paid to switch off at peak hours.',
    ['Flexibility: Shifting demand is a fast way to relieve a strained grid.'],
    ['Scale: Taking part is voluntary, and few users have joined so far.'],
    'A cheap way to buy time for the grid.',
  ],
  [
    'science-technology',
    'medical-research',
    'fixture-feed-8',
    'scary',
    7,
    1680,
    'Resistance',
    'Hospitals report more infections that resist last-line antibiotics',
    'Rise in infections resistant to last-resort drugs',
    'Hospitals in a national surveillance network reported a sharp rise in infections that resist the antibiotics doctors keep for the hardest cases. Most were picked up in intensive care units. Infection specialists say few new drugs are close to approval.',
    'When the last-line drugs fail, we are left choosing between bad options.',
    'An intensive care physician',
    'The drugs of last resort are failing more often.',
    ['Severity: Resistant infections are hard to treat and often fatal.', 'Trend: The rise is measured across a national network.'],
    ['Coverage: The network covers large hospitals only.'],
    'A clear warning about a growing health threat.',
  ],
  [
    'science-technology',
    'medical-research',
    'fixture-feed-7',
    'calm',
    6,
    1080,
    'Drug funding',
    'Health agencies propose paying developers up front for new antibiotics',
    'Agencies float new payment model for antibiotics',
    'Several health agencies proposed paying drug developers a fixed yearly sum for new antibiotics, however few doses are sold. New antibiotics are kept in reserve and sell little, so developers struggle to earn back their costs. The agencies will consult on the plan for three months.',
    null,
    null,
    'Paying for antibiotics whether or not they are used.',
    ['Incentives: The plan addresses why companies stop developing antibiotics.', 'Coordination: Several agencies would act together.'],
    ['Stage: The plan is a proposal and may change.'],
    'A structural fix to a broken market, still on paper.',
  ],
  [
    'science-technology',
    'medical-research',
    'fixture-feed-8',
    'frustrating',
    6,
    504,
    'Drug pipeline',
    'A second small antibiotic developer closes despite an approved drug',
    'Antibiotic maker shuts down',
    'A small company that brought a new antibiotic to market announced it will close, the second such closure this year. Its drug was approved but sold too little to cover the company’s costs. Another manufacturer is in talks to take over production.',
    'An approved drug was not enough to keep the lights on.',
    'The company’s closing statement',
    'Approved, then abandoned.',
    ['Access: Patients could lose a working drug if production stops.', 'Signal: The closure discourages other developers.'],
    ['Continuity: Another manufacturer may keep the drug available.'],
    'A sign that the market for new antibiotics is failing.',
  ],
  [
    'human-development',
    'education',
    'fixture-feed-2',
    'frustrating',
    6,
    1488,
    'Teachers',
    'Rural schools go without science teachers as vacancies pile up',
    'Science posts left empty in rural schools',
    'A survey of rural secondary schools found that two in five have no qualified science teacher. Many posts have been open for more than a year. Head teachers say young teachers leave for cities, where pay and housing are better.',
    null,
    null,
    'Two in five rural schools without a science teacher.',
    ['Breadth: The shortage affects a large share of rural pupils.', 'Persistence: Many posts have been empty for over a year.'],
    ['Measurement: The survey relies on what schools report.'],
    'A persistent gap in basic education.',
  ],
  [
    'human-development',
    'education',
    'fixture-feed-1',
    'calm',
    6,
    1128,
    'Teacher housing',
    'Education ministry offers housing grants to teachers who move to rural schools',
    'Housing grants for rural teachers',
    'The education ministry will pay a housing grant to qualified teachers who take posts in rural schools for at least three years. The grant covers about half of a typical rent. The first payments are due at the start of the next school year.',
    'Housing is the first question every candidate asks.',
    'A regional education officer',
    'Help with rent to fill rural classrooms.',
    ['Response: The grant targets the reason teachers give for leaving.'],
    ['Evidence: It is not yet known whether the grant will fill the posts.'],
    'A targeted response, with results still to come.',
  ],
]

/**
 * Readable fixture slug from a title.
 * @param {string} text
 */
function slugify(text) {
  return text
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60)
}

/** @param {string} slug */
function issueSpec(slug) {
  return ISSUE_SPECS.find(spec => spec.slug === slug)
}

/**
 * Top-level slug of an issue or child issue slug, or undefined.
 * @param {string} slug
 */
export function topLevelSlug(slug) {
  for (const spec of ISSUE_SPECS) {
    if (spec.slug === slug || spec.children.some(([childSlug]) => childSlug === slug)) return spec.slug
  }
  return undefined
}

/**
 * An issue as a public story names it: with its parent, the homepage section of a sub-area (null for
 * a top-level issue).
 * @param {string} slug
 * @returns {PublicStoryIssue}
 */
function storyIssue(slug) {
  for (const spec of ISSUE_SPECS) {
    if (spec.slug === slug) return { name: spec.name, slug: spec.slug, parent: null }
    const child = spec.children.find(([childSlug]) => childSlug === slug)
    if (child) return { name: child[1], slug: child[0], parent: { name: spec.name, slug: spec.slug } }
  }
  throw new Error(`a fixture names an issue the fixtures do not have: ${slug}`)
}

/**
 * The AI marker of a listed story (`aiGeneratedMarker` in server/src/lib/aiProvenance.ts): the text
 * fields that carry text, then `overview` while the story is in an ongoing story.
 * @param {Record<string, unknown> & { overview: unknown }} story
 * @returns {AiMarker}
 */
function aiMarker(story) {
  return {
    fields: [...AI_STORY_FIELDS.filter(field => Boolean(story[field])), ...(story.overview ? ['overview'] : [])],
    model: 'fixture-model',
    digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA,
  }
}

/**
 * @param {Date} now the run's start
 * @param {string} apiOrigin the fixture API's origin, for media and feed URLs
 * @param {FixtureProduct} product the product values the fixtures use (`loadProduct`)
 */
export function buildFixtures(now, apiOrigin, product) {
  const { copy } = product
  const hoursAgo = (/** @type {number} */ hours) => new Date(now.getTime() - hours * 3600_000).toISOString()

  /** @type {Omit<FixtureStory, 'overview' | 'sources' | 'aiGenerated'>[]} */
  const base = STORY_SPECS.map((spec, index) => {
    const [
      issueSlug,
      childSlug,
      feedId,
      emotionTag,
      relevance,
      ageHours,
      titleLabel,
      title,
      sourceTitle,
      summary,
      quote,
      quoteAttribution,
      blurb,
      reasons,
      antifactors,
      verdict,
    ] = spec
    const feed = FEEDS.find(f => f.id === feedId) ?? FEEDS[0]
    const slug = slugify(title)
    return {
      id: `fixture-story-${index + 1}`,
      slug,
      sourceUrl: `https://example.org/fixture/${slug}`,
      sourceTitle,
      title,
      titleLabel,
      dateCrawled: hoursAgo(ageHours + 2),
      datePublished: hoursAgo(ageHours),
      status: /** @type {const} */ ('published'),
      relevancePre: Math.max(1, relevance - 1),
      relevance,
      emotionTag,
      summary,
      quote,
      quoteAttribution,
      marketingBlurb: blurb,
      relevanceReasons: reasons.map(r => `- ${r}`).join('\n'),
      relevanceSummary: verdict,
      antifactors: antifactors.map(a => `- ${a}`).join('\n'),
      issue: storyIssue(childSlug ?? issueSlug),
      feed: { id: feed.id, title: feed.title, displayTitle: feed.displayTitle, issue: storyIssue(feed.issueSlug) },
    }
  }).sort((a, b) => String(b.datePublished).localeCompare(String(a.datePublished)))

  // A few researched stories: the cards' outside sources, and the cited version their link lands on
  const researched = new Map(
    RESEARCH_SPECS.map(spec => {
      const story = base.find(s => s.title === spec.title)
      if (!story?.slug) throw new Error(`research names a story the fixtures do not have: ${spec.title}`)
      return [story.id, researchFor({ ...story, slug: story.slug }, spec)]
    }),
  )
  const overviews = buildOverviews({
    stories: base,
    issueOf: storyIssue,
    now,
    compactTimeline: product.compactTimeline,
    homepageSections: ISSUE_SPECS.map(spec => spec.slug),
  })
  const glossary = buildGlossary({ stories: base, overviews: overviews.pages, now })

  /** @type {FixtureStory[]} */
  const stories = base.map(story => {
    const listed = { ...story, overview: overviews.fieldOfStory[story.id] ?? null, sources: researched.get(story.id)?.sources ?? null }
    return { ...listed, aiGenerated: aiMarker(listed) }
  })

  /** @type {Record<string, FixtureStoryDetail>} */
  const storyDetails = Object.fromEntries(
    stories.flatMap(story => {
      if (!story.slug) return []
      const research = researched.get(story.id)?.research ?? null
      // `aiGeneratedDetailMarker`: `research` joins the fields with a researched version; no story has Updates
      const aiGenerated = { ...story.aiGenerated, fields: [...story.aiGenerated.fields, ...(research ? ['research'] : [])] }
      return [[story.slug, { ...story, research, researched: research !== null, updates: [], aiGenerated }]]
    }),
  )

  const storyTopLevel = (/** @type {FixtureStory} */ story) => story.issue?.parent?.slug ?? story.issue?.slug ?? story.feed.issue.slug
  const sourceNamesFor = (/** @type {string} */ slug) => FEEDS.filter(feed => feed.issueSlug === slug).map(feed => feed.displayTitle ?? feed.title)

  /** @type {PublicIssue[]} */
  const issues = ISSUE_SPECS.map(spec => {
    const issueStories = stories.filter(story => storyTopLevel(story) === spec.slug)
    return {
      id: `fixture-issue-${spec.slug}`,
      name: spec.name,
      slug: spec.slug,
      description: `Invented fixture stories about ${spec.name.toLowerCase()}.`,
      intro: `These ${spec.name} stories are invented for the site harness. They show how the page lays out real coverage.`,
      evaluationIntro: 'Stories on this page are rated on three questions:',
      evaluationCriteria: ['How many people does it affect?', 'How much does it change their lives?', 'How lasting is the change?'],
      sourceNames: sourceNamesFor(spec.slug),
      makeADifference: [
        { label: 'An invented organization working on this', url: 'https://example.org/fixture/make-a-difference' },
        { label: 'Another invented way to help', url: 'https://example.net/fixture/help' },
      ],
      parentId: null,
      publishedStoryCount: issueStories.length,
      children: spec.children.map(([slug, name]) => ({
        id: `fixture-issue-${slug}`,
        name,
        slug,
        description: `Invented fixture stories about ${name.toLowerCase()}.`,
        intro: '',
        evaluationIntro: '',
        evaluationCriteria: [],
        sourceNames: sourceNamesFor(spec.slug).slice(0, 1),
        makeADifference: [],
        parentId: `fixture-issue-${spec.slug}`,
        publishedStoryCount: stories.filter(story => story.issue?.slug === slug).length,
      })),
    }
  })

  /** @type {FixtureHomepage} */
  const homepage = {
    issues,
    storiesByIssue: Object.fromEntries(
      ISSUE_SPECS.map(spec => {
        const own = stories.filter(story => storyTopLevel(story) === spec.slug)
        const bucket = (/** @type {(s: FixtureStory) => boolean} */ keep) => own.filter(keep).slice(0, STORIES_PER_BUCKET)
        return [
          spec.slug,
          {
            uplifting: bucket(s => s.emotionTag === 'uplifting'),
            calm: bucket(s => s.emotionTag === 'calm'),
            negative: bucket(s => s.emotionTag === 'frustrating' || s.emotionTag === 'scary'),
          },
        ]
      }),
    ),
    ongoing: overviews.homepage,
  }

  /** @type {FixtureSources} */
  const sources = { byRegion: {}, byIssue: {}, totalCount: FEEDS.length }
  for (const feed of FEEDS) {
    const name = feed.displayTitle ?? feed.title
    ;(sources.byRegion[feed.region] ??= []).push(name)
    ;(sources.byIssue[issueSpec(feed.issueSlug)?.name ?? feed.issueSlug] ??= []).push(name)
  }

  const newsletterStory = (/** @type {FixtureStory} */ story) => ({
    headline: String(story.title),
    title: story.title,
    titleLabel: story.titleLabel,
    sourceTitle: story.sourceTitle,
    sourceUrl: story.sourceUrl,
    publisher: story.feed.displayTitle ?? story.feed.title,
    slug: story.slug,
  })

  /** Two stories per section for the issue `week` weeks back, in the issue's order. */
  const newsletterPicks = (/** @type {number} */ week) =>
    ISSUE_SPECS.flatMap(spec => stories.filter(story => storyTopLevel(story) === spec.slug).slice(week, week + 2))

  /**
   * The issue's headlines as the API ranks them (topHeadlines, server/src/services/newsletterInbox.ts):
   * most relevant first, ties in the issue's order.
   */
  const rankedHeadlines = (/** @type {number} */ week) =>
    [...newsletterPicks(week)].sort((a, b) => (b.relevance ?? -1) - (a.relevance ?? -1)).map(story => String(story.title))

  /** @type {PublicNewsletterIssue[]} */
  const newsletters = [0, 1, 2].map(week => {
    // Laid out as buildContent() in server/src/services/newsletter.ts writes them (after
    // toWebMarkdown() took the markers out): a publisher line, then the summary, or the quote for
    // every third story that has one
    const picked = newsletterPicks(week)
    let position = 0
    const storyBlock = (/** @type {FixtureStory} */ story) => {
      const useQuote = position++ % 3 === 2 && story.quote && story.quoteAttribution
      // toWebMarkdown() also drops the "relevance analysis" link: the heading links the story page
      const meta = [story.feed.displayTitle ?? story.feed.title, `[original article](${story.sourceUrl})`].join(' · ')
      const body = useQuote ? `> "${story.quote}"\n> — ${story.quoteAttribution}` : story.summary
      return `## ${story.title}\n${meta}\n\n${body}`
    }
    const sections = ISSUE_SPECS.map(spec => {
      const own = picked.filter(story => storyTopLevel(story) === spec.slug)
      if (own.length === 0) return ''
      return `# ${spec.name}\n\n${own.map(storyBlock).join('\n\n')}`
    }).filter(Boolean)
    const number = 3 - week
    // Shaped like a real issue title ("Week 42, 2026")
    const title = `Fixture week ${number}, 2026`
    return {
      slug: `fixture-issue-${number}`,
      title,
      // Only the full edition: Actually Uplifting's issues go out once its segments are set
      edition: /** @type {const} */ ('full'),
      publishedAt: hoursAgo(30 + week * 24 * 7),
      // leadLine() in server/src/services/newsletterInbox.ts: a title that is not "Week N, YYYY" leads
      // whole; every fixture story has a page, and its headline fits
      leadLine: `${title}: ${rankedHeadlines(week)[0]}`,
      aiLabel: { lead: copy.NEWSLETTER_TOP_LABEL.lead, text: copy.NEWSLETTER_TOP_LABEL.text },
      content: `${sections.join('\n\n---\n\n')}\n`,
      stories: picked.map(newsletterStory),
      aiGenerated: { fields: ['content', 'stories', 'leadLine'], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
    }
  })

  /** @type {PublicNewsletterIssueSummary[]} */
  const newsletterSummaries = newsletters.map((issue, week) => ({
    slug: issue.slug,
    title: issue.title,
    edition: issue.edition,
    publishedAt: issue.publishedAt,
    storyCount: issue.stories.length,
    topHeadlines: rankedHeadlines(week).slice(0, 3),
  }))

  const episodeStory = (/** @type {FixtureStory} */ story) => ({
    title: String(story.title),
    publisher: story.feed.displayTitle ?? story.feed.title,
    sourceUrl: story.sourceUrl,
    slug: story.slug,
  })

  /** @type {PublicPodcastEpisodeDetail[]} */
  const episodes = [0, 1, 2].map(week => {
    const picked = ISSUE_SPECS.map(spec => stories.filter(story => storyTopLevel(story) === spec.slug)[week]).filter(s => s !== undefined)
    const number = 3 - week
    /** @type {PublicPodcastEpisodeDetail['transcript']} */
    const transcript = [
      {
        story: null,
        turns: [
          { speaker: 'Host A', text: copy.PODCAST_OPENER },
          { speaker: 'Host B', text: `This is fixture episode ${number}, made up for the site harness. ${picked.length} stories this week.` },
        ],
      },
      ...picked.map(story => ({
        story: episodeStory(story),
        turns: /** @type {{ speaker: 'Host A' | 'Host B', text: string }[]} */ ([
          { speaker: 'Host A', text: `First up: ${story.title}.` },
          { speaker: 'Host B', text: String(story.summary) },
          { speaker: 'Host A', text: `Why it matters: ${story.relevanceSummary}` },
        ]),
      })),
      { story: null, turns: [{ speaker: 'Host A', text: copy.PODCAST_SIGN_OFF }] },
    ]
    return {
      id: `fixture-episode-${number}`,
      title: `Fixture episode ${number}: ${picked.map(s => String(s.titleLabel).toLowerCase()).join(', ')}`,
      edition: /** @type {const} */ ('full'),
      aiLine: copy.PODCAST_EPISODE_AI_LINE,
      summary: `An invented episode about ${picked.map(s => String(s.titleLabel).toLowerCase()).join(', ')}.`,
      publishedAt: hoursAgo(20 + week * 24 * 7),
      durationSec: 312 - week * 17,
      audioUrl: `${apiOrigin}/fixture-media/episode-${number}.wav`,
      audioBytes: 16044,
      transcriptUrl: null,
      stories: picked.map(episodeStory),
      aiGenerated: { fields: ['title', 'summary', 'audioUrl', 'transcriptUrl', 'transcript'], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
      transcript,
    }
  })

  /** @type {PublicPodcastResponse} */
  const podcast = {
    show: {
      title: 'Actually Relevant',
      description: copy.PODCAST_SHOW_DESCRIPTION,
      feedUrl: `${apiOrigin}/api/podcast/feed.xml`,
      artworkUrl: `${apiOrigin}/fixture-media/artwork.svg`,
      listenLinks: [
        { name: 'Apple Podcasts', url: 'https://podcasts.apple.com/us/podcast/fixture/id0000000000' },
        { name: 'Spotify', url: 'https://open.spotify.com/show/fixture' },
        { name: 'Pocket Casts', url: 'https://pca.st/fixture' },
      ],
    },
    episodes: episodes.map(({ transcript: _transcript, ...episode }) => {
      /** @type {PublicPodcastEpisode} */
      const listed = {
        ...episode,
        aiGenerated: { fields: ['title', 'summary', 'audioUrl', 'transcriptUrl'], digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA },
      }
      return listed
    }),
    // Actually Uplifting's show is closed in production (`isEditionOpen` in server/src/services/podcastEdition.ts)
    upliftingShowOpen: false,
  }

  /** @type {StoryContextView} the answer of every story's context while the step is off: no cards */
  const storyContext = { boxes: [], sources: [], asOf: null, aiGenerated: { fields: [], model: 'fixture-model', digitalSourceType: IPTC_TRAINED_ALGORITHMIC_MEDIA } }

  /** The outside outlets' hosts the research names, whose icons the fixture API answers. */
  const sourceHosts = [...new Set([...researched.values()].flatMap(r => r.research.sources.flatMap(s => (s.origin === 'source' && s.host ? [s.host] : []))))]

  return { stories, storyDetails, issues, homepage, sources, newsletters, newsletterSummaries, podcast, episodes, overviews, glossary, storyContext, sourceHosts }
}

/**
 * The site's pages these fixtures fill, for `--list-routes`: the static pages, then each child
 * issue, story, newsletter issue, episode transcript, ongoing story and glossary entry (the dynamic
 * routes in client/src/App.tsx), with the ongoing and glossary indexes before their pages.
 * @param {ReturnType<typeof buildFixtures>} fixtures
 * @param {string[]} staticPaths the paths in shared/routes.json
 * @returns {string[]}
 */
export function fixtureRoutes(fixtures, staticPaths) {
  const routes = [
    ...staticPaths,
    ...fixtures.issues.flatMap(issue => (issue.children ?? []).map(child => `/issues/${child.slug}`)),
    ...fixtures.stories.map(story => `/stories/${story.slug}`),
    ...fixtures.newsletters.map(issue => `/newsletter/${issue.slug}`),
    ...fixtures.episodes.map(episode => `/podcast/${episode.id}/transcript`),
    '/ongoing',
    ...fixtures.overviews.pages.map(overview => `/ongoing/${overview.slug}`),
    '/glossary',
    ...fixtures.glossary.pages.map(entry => `/glossary/${entry.slug}`),
  ]
  // A static path may already name an index
  return [...new Set(routes)]
}
