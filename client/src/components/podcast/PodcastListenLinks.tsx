import type { PodcastEdition } from '@shared/types'
import { usePodcastEpisodes } from '../../hooks/usePodcastEpisodes'
import { FOCUS_RING } from '../../lib/control-classes'
import { MAIN_SHOW_FALLBACK_LINKS } from '../../lib/podcast'

/** A small outlined pill, a 24px target or more (WCAG 2.5.8), its name its visible text with "Listen on" before it. */
const PILL = `inline-flex min-h-7 items-center rounded-full border border-neutral-300 bg-white px-3 text-sm font-medium text-neutral-800 transition-colors hover:border-neutral-400 hover:bg-neutral-50 ${FOCUS_RING}`

/**
 * A show's listings (`listenLinks` from the public podcast API, in its order) as a row of small
 * links, for the podcast offers outside /podcast: an issue page's footer and the story page's band.
 * The main show shows its Apple Podcasts listing until its data arrives, and keeps it if the data
 * fails; another show shows nothing until then. `load` false holds the request back (the story band,
 * until it comes near the screen), showing the same as before the data arrives.
 */
export default function PodcastListenLinks({
  edition = 'full',
  load = true,
  className = '',
}: {
  edition?: PodcastEdition
  load?: boolean
  className?: string
}) {
  const { data } = usePodcastEpisodes(edition, { enabled: load })
  const links = data?.show.listenLinks ?? (edition === 'full' ? MAIN_SHOW_FALLBACK_LINKS : [])
  if (links.length === 0) return null
  return (
    <ul className={`flex flex-wrap items-center gap-2 ${className}`}>
      {links.map(link => (
        <li key={link.url}>
          <a href={link.url} target="_blank" rel="noopener noreferrer" className={PILL}>
            <span className="sr-only">Listen on </span>
            {link.name}
            <span className="sr-only"> (opens in new tab)</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
