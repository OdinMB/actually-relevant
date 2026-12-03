import { Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { SEO, CommonOgTags } from '../lib/seo'
import { sectionOgImage } from '../lib/api'
import { FOCUS_RING } from '../lib/control-classes'
import { loadStateOf } from '../lib/loadState'
import { arrangeOngoing } from '../lib/ongoing-index'
import type { ServedOverviewListItem } from '../lib/ongoing-served'
import { buildBreadcrumbSchema } from '../lib/structured-data'
import { usePublicOverviews } from '../hooks/usePublicOverviews'
import StructuredData from '../components/StructuredData'
import LoadFailure from '../components/LoadFailure'
import { OngoingIndexSkeleton } from '../components/skeletons'
import { ActiveCard, DevelopmentGroup, GoneQuietList } from '../components/overview/OngoingIndexCards'

const BACK_LINK = `text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-1`

const TITLE = `Ongoing stories - ${SEO.siteName}`
// "…and where things stand now" waits for the stands to switch on (.context/overviews.md, "Where this stands")
const DESCRIPTION = 'The developments we follow as one story: each with a timeline of our stories.'
const URL = `${SEO.siteUrl}/ongoing`

function IndexHead() {
  return (
    <>
      <Helmet>
        <title>{TITLE}</title>
        <meta name="description" content={DESCRIPTION} />
        <link rel="canonical" href={URL} />
        <meta property="og:title" content={TITLE} />
        <meta property="og:description" content={DESCRIPTION} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={URL} />
        {CommonOgTags(sectionOgImage('ongoing'))}
      </Helmet>
      <StructuredData data={buildBreadcrumbSchema([{ name: 'Home', url: SEO.siteUrl }, { name: 'Ongoing stories' }])} />
    </>
  )
}

function NotFound() {
  return (
    <div className="page-section text-center">
      <Helmet>
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="page-title">Page Not Found</h1>
      <p className="text-neutral-500 mb-6">There is nothing here yet.</p>
      <Link to="/" className={BACK_LINK}>
        &larr; Back to home
      </Link>
    </div>
  )
}

/** The developments, arranged: "Most active now", "Also developing" by area, "Gone quiet". */
function Arranged({ overviews, now }: { overviews: ServedOverviewListItem[]; now: Date }) {
  const { leaders, groups, quiet } = arrangeOngoing(overviews, now)
  const developing = groups.reduce((sum, g) => sum + g.overviews.length, 0)
  return (
    <>
      {leaders.length > 0 && (
        <section aria-labelledby="ongoing-active" className="mb-16">
          <h2 id="ongoing-active" className="mb-5 flex items-center justify-center gap-2 text-sm font-bold uppercase tracking-widest text-neutral-800">
            <span aria-hidden="true" className="h-2 w-2 rounded-full bg-brand-500" /> Most active now
          </h2>
          <div className="grid gap-4 lg:grid-cols-3 lg:grid-rows-2">
            {leaders.map((o, i) => (
              <ActiveCard key={o.slug} overview={o} big={i === 0} now={now} />
            ))}
          </div>
        </section>
      )}
      {groups.length > 0 && (
        <section aria-labelledby="ongoing-also" className="mb-16">
          <div className="mb-8 flex flex-wrap items-baseline justify-between gap-2 border-b-2 border-neutral-900 pb-2">
            <h2 id="ongoing-also" className="text-2xl font-bold text-neutral-900">
              {leaders.length > 0 ? 'Also developing' : 'Developing'}
            </h2>
            <p className="text-xs text-neutral-500">{groupsLine(developing, groups.length)}</p>
          </div>
          <div className="space-y-12">
            {groups.map(g => (
              <DevelopmentGroup key={g.area?.slug ?? 'other'} group={g} now={now} />
            ))}
          </div>
        </section>
      )}
      {quiet.length > 0 && (
        <section aria-labelledby="ongoing-quiet">
          <div className="mb-4 flex items-baseline justify-between border-b border-neutral-200 pb-2">
            <h2 id="ongoing-quiet" className="text-sm font-bold uppercase tracking-widest text-neutral-500">
              Gone quiet
            </h2>
            <p className="text-xs text-neutral-500">No new reporting in recent weeks</p>
          </div>
          <GoneQuietList overviews={quiet} />
        </section>
      )}
    </>
  )
}

/** "20 developments in 5 issue areas". */
const groupsLine = (developments: number, areas: number) =>
  `${developments} ${developments === 1 ? 'development' : 'developments'} in ${areas} ${areas === 1 ? 'issue area' : 'issue areas'}`

/**
 * `/ongoing` (`.context/public-website.md`, "Ongoing stories"; the owner's B3 of 2026-12-03): the
 * busiest developments first, the other open ones by issue area, then those gone quiet
 * (`arrangeOngoing`), each with its activity strip. Not prerendered; "not found" with its `noindex`
 * while overviews are switched off, when the API says `on: false`. Not filtered by the mood dial.
 */
export default function OverviewsIndexPage() {
  const query = usePublicOverviews()
  // Never prerendered: the not-found view and its noindex always show (lib/loadState.ts)
  const loadState = loadStateOf(query, false)

  if (loadState === 'loading') return <OngoingIndexSkeleton />
  if (loadState === 'failed')
    return (
      <LoadFailure title="The ongoing stories couldn't load" query={query} className="page-section">
        <Link to="/" className={BACK_LINK}>
          &larr; Back to home
        </Link>
      </LoadFailure>
    )
  if (!query.data?.on) return <NotFound />

  const { overviews } = query.data
  return (
    <>
      <IndexHead />
      <div className="page-section-wide">
        <h1 className="mb-4 text-center text-4xl font-bold md:text-5xl">Ongoing Stories</h1>
        <p className="mx-auto mb-10 max-w-2xl text-center text-lg text-neutral-600 md:mb-14 md:text-xl">
          The developments we follow as one story. The busiest come first; each dot is one of our stories over the last six months.
        </p>
        {overviews.length === 0 ? (
          <p className="text-center text-neutral-500">No ongoing stories right now.</p>
        ) : (
          <Arranged overviews={overviews} now={new Date()} />
        )}
      </div>
    </>
  )
}
