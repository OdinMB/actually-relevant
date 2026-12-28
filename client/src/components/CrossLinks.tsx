import { Link } from 'react-router-dom'
import type { PodcastEdition } from '@shared/types'
import { useSubscribe } from './SubscribeProvider'
import { useUpliftingEdition } from '../contexts/PositivityContext'
import { usePodcastEpisodes } from '../hooks/usePodcastEpisodes'
import { useNearViewport } from '../hooks/useNearViewport'
import { FOCUS_RING, TEXT_LINK } from '../lib/control-classes'
import { PODCAST_SHOWS, PODCAST_SUBSCRIBE_PATH } from '../lib/podcast'
import { NewsletterIcon, PodcastIcon } from '../layouts/public/icons'
import PodcastListenLinks from './podcast/PodcastListenLinks'

/*
 * The newsletter and the podcast are the site's two weekly products. The pages of each end with a
 * one-line offer of the other, and every story page with a button for each, after the main content
 * (.context/public-website.md, "Cross-links").
 */

/**
 * On /newsletter and each issue page: the podcast. Inside the Actually Uplifting edition (the dial at
 * its far end) it offers the Actually Uplifting podcast instead, once that show is public; whether it
 * is, is asked only inside the edition. `withListenLinks` (issue pages) adds the offered show's
 * listings under the line.
 */
export function PodcastCrossLink({ className = '', withListenLinks = false }: { className?: string; withListenLinks?: boolean }) {
  const insideEdition = useUpliftingEdition()
  const { data } = usePodcastEpisodes('full', { enabled: insideEdition })
  const show: PodcastEdition = insideEdition && data?.upliftingShowOpen ? 'uplifting' : 'full'
  const line = (
    <p className={`text-sm text-neutral-600 ${withListenLinks ? '' : className}`}>
      Prefer to listen?{' '}
      {show === 'uplifting' ? (
        <>
          <Link to={PODCAST_SHOWS.uplifting.path} className={TEXT_LINK}>
            Try the {PODCAST_SHOWS.uplifting.name} podcast
          </Link>
          , a five-minute briefing on the week&apos;s uplifting news.
        </>
      ) : (
        <>
          <Link to="/podcast" className={TEXT_LINK}>
            Try the weekly podcast
          </Link>
          , a five-minute briefing on the news that matters most.
        </>
      )}
    </p>
  )
  if (!withListenLinks) return line
  // The show the line offers, in the reader's podcast app at one tap
  return (
    <div className={className}>
      {line}
      <PodcastListenLinks edition={show} className="mt-2" />
    </div>
  )
}

/** Under the subtitle of each show's page, once Actually Uplifting is public: the other show. */
export function PodcastShowCrossLink({ edition, className = '' }: { edition: PodcastEdition; className?: string }) {
  if (edition === 'uplifting') {
    return (
      <p className={`text-sm text-neutral-600 ${className}`}>
        For the full picture,{' '}
        <Link to={PODCAST_SHOWS.full.path} className={TEXT_LINK}>
          listen to {PODCAST_SHOWS.full.name}
        </Link>
        , the week&apos;s most relevant news in five minutes.
      </p>
    )
  }
  return (
    <p className={`text-sm text-neutral-600 ${className}`}>
      Only the good news?{' '}
      <Link to={PODCAST_SHOWS.uplifting.path} className={TEXT_LINK}>
        Listen to {PODCAST_SHOWS.uplifting.name}
      </Link>
      , the week&apos;s uplifting stories in five minutes.
    </p>
  )
}

/** On /podcast and each transcript page: the newsletter, signed up for in the site's subscribe dialog. */
export function NewsletterCrossLink({ className = '' }: { className?: string }) {
  const { openSubscribe } = useSubscribe()
  return (
    <p className={`text-sm text-neutral-600 ${className}`}>
      Prefer to read?{' '}
      <button type="button" onClick={() => openSubscribe({ source: 'podcast' })} className={TEXT_LINK}>
        Get the weekly newsletter
      </button>{' '}
      by email, or{' '}
      <Link to="/newsletter" className={TEXT_LINK}>
        read past issues
      </Link>{' '}
      on the web.
    </p>
  )
}

/** An outlined button with an icon, 44px tall on every screen (WCAG 2.5.8 and a comfortable tap). */
const STORY_PRODUCT_BUTTON = `inline-flex items-center justify-center gap-2 min-h-11 rounded-md border border-neutral-300 bg-white px-4 text-sm font-semibold text-neutral-800 transition-colors hover:border-neutral-400 hover:bg-neutral-50 ${FOCUS_RING}`

/**
 * The last thing on each story page: a brand-tinted band, "Get stories like this every week", with
 * the two weekly products side by side, centered. "Newsletter" opens the subscribe dialog, which
 * returns focus to it on close; "Podcast" leads to the podcast page's Subscribe section. Under them,
 * "Prefer to listen?" and the podcast's listings, each opening in a new tab: Apple Podcasts alone
 * until the band comes near the screen, then the show's full list.
 */
export function StoryProductButtons({ className = '' }: { className?: string }) {
  const { openSubscribe } = useSubscribe()
  // The band ends the page: a story view that never gets there asks nothing of the podcast API
  const [ref, near] = useNearViewport<HTMLElement>()
  return (
    <section
      ref={ref}
      aria-labelledby="story-weekly-heading"
      className={`rounded-b-xl border-t-4 border-brand-700 bg-brand-50 px-4 py-7 text-center ${className}`}
    >
      <h2 id="story-weekly-heading" className="mb-4 text-base font-semibold text-neutral-800 sm:text-lg">
        Get stories like this every week
      </h2>
      <div className="flex flex-wrap justify-center gap-3">
        <button type="button" onClick={() => openSubscribe({ source: 'story_end' })} className={STORY_PRODUCT_BUTTON}>
          <NewsletterIcon className="h-4 w-4 shrink-0 text-brand-700" />
          Newsletter
        </button>
        <Link to={PODCAST_SUBSCRIBE_PATH} className={STORY_PRODUCT_BUTTON}>
          <PodcastIcon className="h-4 w-4 shrink-0 text-brand-700" />
          Podcast
        </Link>
      </div>
      {/* The podcast's listings, for a reader who would rather follow it in their app than open the podcast page */}
      <p className="mt-5 text-sm text-neutral-700">Prefer to listen? Follow the podcast:</p>
      <PodcastListenLinks load={near} className="mt-2 justify-center" />
    </section>
  )
}
