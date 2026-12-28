import { Link, useParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import type { PodcastEdition, PublicPodcastEpisodeDetail, PublicPodcastTranscriptSegment } from '@shared/types'
import { SEO, CommonOgTags } from '../lib/seo'
import { buildBreadcrumbSchema, buildPodcastEpisodeSchema } from '../lib/structured-data'
import { formatEpisodeDate, formatEpisodeDuration, podcastSubscribePath, podcastTranscriptPath, PODCAST_SHOWS } from '../lib/podcast'
import StructuredData from '../components/StructuredData'
import AiText from '../components/ai/AiText'
import { AI_DISCLOSURE_COPY } from '../components/ai/aiDisclosureCopy'
import { NewsletterCrossLink } from '../components/CrossLinks'
import EpisodeStoryList, { PODCAST_LINK_CLASS } from '../components/podcast/EpisodeStoryList'
import PodcastSubtitle from '../components/podcast/PodcastSubtitle'
import { usePodcastEpisode } from '../hooks/usePodcastEpisodes'
import LoadFailure from '../components/LoadFailure'
import { loadStateOf } from '../lib/loadState'
import { cutAtWord } from '../lib/plainText'
import { sectionOgImage } from '../lib/api'

const BACK_LINK_CLASS = 'text-brand-700 hover:text-brand-800 font-normal focus-visible:ring-2 focus-visible:ring-brand-500 rounded px-1'

/** All episodes of the episode's show (the main show's page when the episode is not known). */
function BackToPodcast({ edition = 'full' }: { edition?: PodcastEdition }) {
  return (
    <Link to={PODCAST_SHOWS[edition].path} className={BACK_LINK_CLASS}>
      &larr; All episodes
    </Link>
  )
}

/**
 * The episode's head tags. The backend writes the same for crawlers that run no JavaScript
 * (server/src/services/pagePreviews.ts); change both together.
 */
function EpisodeHead({ episode }: { episode: PublicPodcastEpisodeDetail }) {
  const url = `${SEO.siteUrl}${podcastTranscriptPath(episode.id)}`
  const title = `Transcript: ${episode.title} - ${SEO.siteName}`
  const description = `${AI_DISCLOSURE_COPY.podcastTranscriptDescriptionPrefix}${episode.summary}`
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
        <meta property="article:published_time" content={episode.publishedAt} />
        {CommonOgTags(sectionOgImage('podcast'))}
      </Helmet>
      <StructuredData data={buildPodcastEpisodeSchema(episode)} />
      <StructuredData
        data={buildBreadcrumbSchema([
          { name: 'Home', url: SEO.siteUrl },
          { name: episode.edition === 'uplifting' ? PODCAST_SHOWS.uplifting.name : 'Podcast', url: `${SEO.siteUrl}${PODCAST_SHOWS[episode.edition].path}` },
          { name: episode.title },
        ])}
      />
    </>
  )
}

/** One part of the conversation: the story heading (if it is about a story), then one paragraph per turn. */
function TranscriptSegment({ segment }: { segment: PublicPodcastTranscriptSegment }) {
  const { story } = segment
  return (
    <div className="space-y-3">
      {story && (
        <h3 className="pt-4 text-lg font-semibold text-neutral-900">
          {story.slug ? (
            <Link to={`/stories/${story.slug}`} className={PODCAST_LINK_CLASS}>
              {story.title}
            </Link>
          ) : (
            story.title
          )}
        </h3>
      )}
      {segment.turns.map((turn, i) => (
        <p key={i} data-transcript-turn className="text-neutral-800 leading-relaxed">
          <span className="font-semibold text-neutral-900">{turn.speaker}:</span> {turn.text}
        </p>
      ))}
    </div>
  )
}

function NotFound() {
  return (
    <div className="page-section text-center">
      <Helmet>
        <meta name="robots" content="noindex" />
      </Helmet>
      <h1 className="page-title">Episode Not Found</h1>
      <p className="text-neutral-500 mb-6">This episode may have been taken down or is not yet published.</p>
      <BackToPodcast />
    </div>
  )
}

/**
 * A published episode's transcript page (`/podcast/:id/transcript`): the "AI" badge and title,
 * date and duration, the /podcast AI subtitle, the player, then the conversation as spoken (opener
 * and sign-off included) with a heading per story, then the story list, links to all episodes and
 * the Subscribe section of the episode's own show (/podcast or /podcast/uplifting), and the
 * newsletter offer. Loads client-side like a story page; not prerendered, listed in the server sitemap.
 */
export default function PodcastTranscriptPage() {
  const { id = '' } = useParams<{ id: string }>()
  const episodeQuery = usePodcastEpisode(id)
  const episode = episodeQuery.data
  // Never prerendered: the not-found view and its noindex always show (lib/loadState.ts)
  const loadState = loadStateOf(episodeQuery, false)

  if (loadState === 'loading')
    return (
      <div className="page-section py-16 min-h-[60vh]" aria-busy="true">
        <p className="text-neutral-500">Loading transcript…</p>
      </div>
    )
  if (loadState === 'failed')
    return (
      <LoadFailure title="This transcript couldn't load" query={episodeQuery} className="page-section">
        <BackToPodcast />
      </LoadFailure>
    )
  if (!episode) return <NotFound />

  const duration = formatEpisodeDuration(episode.durationSec)
  return (
    <>
      <EpisodeHead episode={episode} />
      <article className="page-section py-16">
        <AiText as="h1" className="page-title" field="title" badge badgeClassName="mr-2 align-middle">
          {episode.title}
        </AiText>
        <p className="text-sm text-neutral-600 text-center">
          <time dateTime={episode.publishedAt}>{formatEpisodeDate(episode.publishedAt)}</time>
          {duration && <> · {duration}</>}
        </p>
        <PodcastSubtitle className="page-intro mt-4" />
        <audio controls preload="none" src={episode.audioUrl} className="mt-6 w-full" aria-label={`Play episode: ${episode.title}`} />

        <AiText as="section" aria-labelledby="transcript-heading" className="mt-10" field="transcript">
          <h2 id="transcript-heading" className="section-heading mb-4">
            Transcript
          </h2>
          <div className="space-y-3">
            {episode.transcript.map((segment, i) => (
              <TranscriptSegment key={i} segment={segment} />
            ))}
          </div>
        </AiText>

        {episode.stories.length > 0 && (
          <section aria-labelledby="transcript-stories-heading" className="mt-10">
            <h2 id="transcript-stories-heading" className="section-heading mb-2">
              Stories in this episode
            </h2>
            <EpisodeStoryList stories={episode.stories} />
          </section>
        )}

        <div className="border-t border-neutral-200 pt-6 mt-10 flex flex-wrap justify-between gap-4">
          <BackToPodcast edition={episode.edition} />
          <Link to={podcastSubscribePath(episode.edition)} className={BACK_LINK_CLASS}>
            Subscribe to the podcast
          </Link>
        </div>
        <NewsletterCrossLink className="mt-6" />
      </article>
    </>
  )
}
