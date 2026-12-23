import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import type { PublicPodcastEpisode } from '@shared/types'
import AiText from '../ai/AiText'
import PersonNoteBlock from '../PersonNoteBlock'
import ChevronIcon from '../icons/ChevronIcon'
import EpisodeStoryList from './EpisodeStoryList'
import { formatEpisodeDate, formatEpisodeDuration, podcastTranscriptPath } from '../../lib/podcast'

const ACTION_CLASS =
  'inline-flex items-center gap-1 font-medium text-brand-700 hover:text-brand-800 hover:underline focus-visible:ring-2 focus-visible:ring-brand-500 rounded'

/**
 * The episode's secondary area: one quiet row of actions ("Stories (n)" and "Transcript"),
 * where Stories discloses the story list inline below the row and Transcript opens the episode's
 * transcript page. Collapsed by default; the list stays in the DOM (`hidden`) so the toggle's
 * `aria-controls` always resolves.
 */
function EpisodeDetails({ episode }: { episode: PublicPodcastEpisode }) {
  const [open, setOpen] = useState(false)
  const listId = useId()
  const hasStories = episode.stories.length > 0

  return (
    <div className="mt-3 text-sm">
      <div data-episode-actions className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {hasStories && (
          <>
            <button type="button" className={ACTION_CLASS} aria-expanded={open} aria-controls={listId} onClick={() => setOpen(o => !o)}>
              Stories ({episode.stories.length})
              <ChevronIcon open={open} className="h-4 w-4" />
            </button>
            <span aria-hidden="true" className="text-neutral-400">
              ·
            </span>
          </>
        )}
        <Link to={podcastTranscriptPath(episode.id)} className={ACTION_CLASS}>
          Transcript
        </Link>
      </div>
      {hasStories && <EpisodeStoryList stories={episode.stories} id={listId} hidden={!open} />}
    </div>
  )
}

/**
 * One published episode on /podcast: "AI" badge and title, date and duration, summary, a person's
 * one-off note when the episode carries one, player, then the secondary details. The per-episode AI line is not repeated here: the page subtitle and
 * the badge before each title disclose it (the feed keeps the line, .context/ai-transparency.md).
 * The title and summary are marked `data-ai-generated` by their API fields, as on the transcript page.
 */
export default function PodcastEpisode({ episode }: { episode: PublicPodcastEpisode }) {
  const headingId = `episode-${episode.id}`
  const duration = formatEpisodeDuration(episode.durationSec)
  return (
    <article aria-labelledby={headingId} className="border-t border-neutral-200 pt-6">
      {/* Inline, not flex: a wrapped title flows back under the badge instead of indenting */}
      <AiText as="h3" id={headingId} className="text-xl font-semibold text-neutral-900" field="title" badge badgeClassName="mr-1 align-middle">
        {episode.title}
      </AiText>
      <p className="mt-1 text-sm text-neutral-600">
        <time dateTime={episode.publishedAt}>{formatEpisodeDate(episode.publishedAt)}</time>
        {duration && <> · {duration}</>}
      </p>
      <AiText as="p" className="mt-2 text-neutral-700" field="summary">
        {episode.summary}
      </AiText>
      {/* A person's one-off note from the show notes: never AI-generated, never spoken */}
      {episode.note && <PersonNoteBlock note={episode.note} headingLevel="h4" className="mt-3" />}
      <audio controls preload="none" src={episode.audioUrl} className="mt-4 w-full" aria-label={`Play episode: ${episode.title}`} />
      <EpisodeDetails episode={episode} />
    </article>
  )
}
