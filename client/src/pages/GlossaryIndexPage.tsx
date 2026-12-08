import { Link } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { SEO, CommonOgTags } from '../lib/seo'
import { sectionOgImage } from '../lib/api'
import { FOCUS_RING } from '../lib/control-classes'
import { loadStateOf } from '../lib/loadState'
import { buildBreadcrumbSchema } from '../lib/structured-data'
import { usePublicGlossary } from '../hooks/usePublicGlossary'
import StructuredData from '../components/StructuredData'
import LoadFailure from '../components/LoadFailure'
import AiText from '../components/ai/AiText'
import { GlossaryLabel } from '../components/glossary/GlossaryEntry'
import { glossaryPath, storiesLine } from '../components/glossary/glossaryCopy'

const BACK_LINK = `text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-1`

const TITLE = `Glossary - ${SEO.siteName}`
const DESCRIPTION = 'The terms our stories use that a reader may not know, each explained in a few sentences checked against their sources.'
const URL = `${SEO.siteUrl}/glossary`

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
        {CommonOgTags(sectionOgImage('glossary'))}
      </Helmet>
      <StructuredData data={buildBreadcrumbSchema([{ name: 'Home', url: SEO.siteUrl }, { name: 'Glossary' }])} />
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

/**
 * `/glossary` (`.context/glossary.md`, "Public"): every entry shown, by headword, with how many stories
 * it explains. Not prerendered; "not found" with its `noindex` while the glossary is switched off or
 * shows no entry yet, so nothing public exists until entries do.
 */
export default function GlossaryIndexPage() {
  const query = usePublicGlossary()
  // Never prerendered: the not-found view and its noindex always show (lib/loadState.ts)
  const loadState = loadStateOf(query, false)

  if (loadState === 'loading')
    return (
      <div className="page-section min-h-[60vh]" aria-busy="true">
        <p className="text-neutral-500">Loading the glossary…</p>
      </div>
    )
  if (loadState === 'failed')
    return (
      <LoadFailure title="The glossary couldn't load" query={query} className="page-section">
        <Link to="/" className={BACK_LINK}>
          &larr; Back to home
        </Link>
      </LoadFailure>
    )
  if (!query.data?.on || query.data.entries.length === 0) return <NotFound />

  return (
    <>
      <IndexHead />
      <div className="page-section max-w-3xl">
        <h1 className="page-title">Glossary</h1>
        <p className="page-intro">The terms our stories use that a reader may not know, each explained in a few sentences checked against their sources.</p>
        <GlossaryLabel className="mb-8" />
        <ul className="divide-y divide-neutral-100">
          {query.data.entries.map(entry => (
            <li key={entry.slug} className="flex items-baseline justify-between gap-4 py-3">
              <AiText
                as={Link}
                to={glossaryPath(entry.slug)}
                className={`font-semibold text-neutral-900 hover:text-brand-800 ${FOCUS_RING} rounded`}
                field="headword"
              >
                {entry.headword}
              </AiText>
              <span className="shrink-0 text-sm text-neutral-500">{storiesLine(entry.stories)}</span>
            </li>
          ))}
        </ul>
      </div>
    </>
  )
}
