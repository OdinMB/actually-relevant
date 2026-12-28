import { Link, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import type { PublicGlossaryPage } from '@shared/types'
import { SEO, CommonOgTags } from '../lib/seo'
import { sectionOgImage } from '../lib/api'
import { FOCUS_RING } from '../lib/control-classes'
import { formatDate } from '../lib/constants'
import { SITE_LOCALE } from '../siteProfile'
import { loadStateOf } from '../lib/loadState'
import { cutAtWord } from '../lib/plainText'
import { buildBreadcrumbSchema } from '../lib/structured-data'
import { usePublicGlossaryEntry } from '../hooks/usePublicGlossary'
import StructuredData from '../components/StructuredData'
import LoadFailure from '../components/LoadFailure'
import AiBadge from '../components/ai/AiBadge'
import AiText from '../components/ai/AiText'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import InlineSignup from '../components/InlineSignup'
import { FOLLOW_PITCH } from '../config'
import { GlossaryLabel, GlossaryMeta, GlossarySentences, GlossarySources } from '../components/glossary/GlossaryEntry'
import { glossaryHead, glossaryUrl } from '../components/glossary/glossaryCopy'

const BACK_LINK = `text-brand-700 hover:text-brand-800 font-normal ${FOCUS_RING} rounded px-1`

/** The label's words as plain text, for the description: "Researched and written by AI." */
const LABEL_TEXT = `${AI_DISCLOSURE_COPY.glossaryLabel.lead} ${AI_DISCLOSURE_COPY.badgeText}${AI_DISCLOSURE_COPY.glossaryLabel.tail}`

/**
 * The page's head tags. The backend writes the same title, description, address and image for
 * crawlers that run no JavaScript (`glossaryPreview`, server/src/services/pagePreviews.ts).
 */
function EntryHead({ entry }: { entry: PublicGlossaryPage }) {
  const { title, description } = glossaryHead(entry, LABEL_TEXT)
  const url = glossaryUrl(entry.slug)
  return (
    <>
      <Helmet>
        <title>{title}</title>
        <meta name="description" content={cutAtWord(description, 160)} />
        <link rel="canonical" href={url} />
        <meta property="og:title" content={title} />
        <meta property="og:description" content={cutAtWord(description, 200)} />
        <meta property="og:type" content="article" />
        <meta property="og:url" content={url} />
        {CommonOgTags(sectionOgImage('glossary'))}
      </Helmet>
      <StructuredData
        data={buildBreadcrumbSchema([{ name: 'Home', url: SEO.siteUrl }, { name: 'Glossary', url: `${SEO.siteUrl}/glossary` }, { name: entry.headword }])}
      />
    </>
  )
}

function NotFound() {
  return (
    <div className="page-section text-center">
      {/* The address answers 200 (the app shell), so the view itself keeps search engines away */}
      <Helmet>
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="page-title">Glossary Entry Not Found</h1>
      <p className="text-neutral-500 mb-6">This entry may have been taken down or is not shown.</p>
      <Link to="/" className={BACK_LINK}>
        &larr; Back to home
      </Link>
    </div>
  )
}

/**
 * A glossary entry's page, `/glossary/:slug` (`.context/glossary.md`, "Public"): the headword, the AI
 * label, the checked sentences with their sources, when it was checked and how many stories it
 * explains, the ongoing story's timeline when there is one, the newest stories it explains, and the
 * newsletter signup. Not
 * prerendered; a 404 while the glossary is off, or for an entry not shown, shows "not found" with its
 * `noindex`.
 */
export default function GlossaryPage() {
  const { slug = '' } = useParams<{ slug: string }>()
  const query = usePublicGlossaryEntry(slug)
  const entry = query.data
  // Never prerendered: the not-found view and its noindex always show (lib/loadState.ts)
  const loadState = loadStateOf(query, false)

  if (loadState === 'loading')
    return (
      <div className="page-section min-h-[60vh]" aria-busy="true">
        <p className="text-neutral-500">Loading the glossary entry…</p>
      </div>
    )
  if (loadState === 'failed')
    return (
      <LoadFailure title="This glossary entry couldn't load" query={query} className="page-section">
        <Link to="/glossary" className={BACK_LINK}>
          &larr; Back to the glossary
        </Link>
      </LoadFailure>
    )
  if (!entry) return <NotFound />

  return (
    <>
      <EntryHead entry={entry} />
      <article className="page-section max-w-3xl">
        <p className="mb-3 text-xs font-bold uppercase tracking-widest text-neutral-500">
          <Link to="/glossary" className={`${FOCUS_RING} rounded hover:text-brand-800`}>
            Glossary
          </Link>
        </p>
        <AiText as="h1" className="mb-2 text-3xl md:text-4xl font-bold leading-tight" field="headword">
          {entry.headword}
        </AiText>
        <GlossaryLabel className="mb-6" />
        <GlossarySentences entry={entry} className="text-lg" />
        <h2 className="mt-8 mb-3 text-sm font-bold uppercase tracking-wider text-neutral-500">Sources</h2>
        <GlossarySources sources={entry.sources} />
        <GlossaryMeta entry={entry} className="mt-6" />

        {entry.storyList.length > 0 && (
          <AiText as="section" aria-labelledby="glossary-stories-heading" className="mt-10" field="storyList">
            <h2 id="glossary-stories-heading" className="mb-4 text-sm font-bold uppercase tracking-wider text-neutral-500">
              Stories it explains
            </h2>
            <ul className="space-y-3">
              {entry.storyList.map(story => (
                <li key={story.slug}>
                  <Link
                    to={`/stories/${encodeURIComponent(story.slug)}`}
                    className={`font-semibold text-neutral-900 hover:text-brand-800 ${FOCUS_RING} rounded`}
                  >
                    <AiBadge className="mr-1.5 align-middle" /> {story.titleLabel ? `${story.titleLabel}: ` : ''}
                    {story.title}
                  </Link>
                  <p className="text-sm text-neutral-500">{formatDate(story.datePublished, 'UTC', SITE_LOCALE)}</p>
                </li>
              ))}
            </ul>
          </AiText>
        )}

        <InlineSignup heading={FOLLOW_PITCH} idPrefix="glossary-signup" source="glossary_inline" className="mt-10" />
      </article>
    </>
  )
}
