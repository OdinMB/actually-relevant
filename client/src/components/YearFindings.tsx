import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { Link } from 'react-router-dom'
import { FOCUS_RING, TEXT_LINK } from '../lib/control-classes'
import { percentText, type FeedYield, type YearFindings as Findings } from '../lib/yearFindings'
import { InfoIcon } from '../layouts/public/icons'
import ModalDialog from './ModalDialog'
import { CountUp, Reveal } from './year/Reveal'

/*
 * The year in review's findings ("What the AI read to find them", `.context/public-website.md`, "Year in
 * review"): fixed numbers from `lib/yearFindings.ts`, written by people about the AI's ratings, so no AI
 * label of its own (`.context/ai-transparency.md`, row 1's listings). Static: no request, no image, so
 * nothing moves as it loads. The chart is plain HTML: the bars are hidden from screen readers, which get
 * the same numbers from a visually hidden table. Below the first screen the tiles rise in, their numbers
 * count up and the bars grow as they scroll into view (`year/Reveal.tsx`); the static HTML shows the
 * final numbers and full bars. What the numbers can and can't say is a dialog a button under the tiles
 * opens (the owner, 2027-01-01), its list in the static HTML too.
 */

const SUBHEADING = 'mb-2 mt-10 text-xl font-bold text-neutral-900'
const TEXT = 'max-w-3xl text-neutral-600'

const formatCount = (n: number) => n.toLocaleString('en-US')

interface Tile {
  /** The figure as text, or a number that counts up as it scrolls into view, in `format`. */
  figure: string | { value: number; format: (n: number) => string }
  label: string
  /** Full width on phones, where the two-column grid would wrap the figure. */
  wide?: boolean
}

function StatTiles({ findings }: { findings: Findings }) {
  const tiles: Tile[] = [
    { figure: { value: findings.articles, format: formatCount }, label: 'articles looked at' },
    { figure: { value: findings.feeds, format: String }, label: 'news feeds' },
    { figure: `1 in ${findings.publishedOneIn}`, label: `published (${percentText(findings.publishedPercent)})`, wide: true },
    {
      figure: `About 1 in ${findings.offTopicOneIn}`,
      label: 'sports, entertainment, crime or party politics, and almost none of it rated important*',
      wide: true,
    },
  ]
  return (
    <>
      <ul className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-[1fr_1fr_1fr_1.75fr]">
        {tiles.map((tile, i) => (
          <Reveal
            as="li"
            key={tile.label}
            delay={i * 100}
            className={`rounded-xl border border-neutral-200 bg-white p-4 ${tile.wide ? 'col-span-2 lg:col-span-1' : ''}`}
          >
            <span className="block font-nexa text-3xl font-bold leading-tight text-brand-700">
              {typeof tile.figure === 'string' ? tile.figure : <CountUp value={tile.figure.value} format={tile.figure.format} />}
            </span>
            <span className="mt-1 block text-sm leading-snug text-neutral-600">{tile.label}</span>
          </Reveal>
        ))}
      </ul>
      <p className="mt-2 text-sm text-neutral-600">
        *In a random sample of {formatCount(findings.sampleSize)} headlines, coded by topic without seeing the ratings.
      </p>
      <Limits findings={findings} />
    </>
  )
}

const LIMITS_TITLE = 'What these numbers can and can\u2019t say'

/**
 * The numbers' limits, in a dialog a link-style button beside the tiles opens. The list stays in the
 * page while closed (`keepMounted`), so the static HTML carries it. Focus starts on the heading, as in
 * the site's other text dialog (UpliftingEditionDialog), so a screen reader reads the list from its
 * start; ModalDialog gives focus back to the button on close.
 */
function Limits({ findings }: { findings: Findings }) {
  const [open, setOpen] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    if (!open) return
    const frame = requestAnimationFrame(() => headingRef.current?.focus())
    return () => cancelAnimationFrame(frame)
  }, [open])

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className={`mt-3 inline-flex min-h-6 items-center gap-1.5 text-sm font-semibold text-brand-700 underline decoration-brand-300 underline-offset-2 hover:text-brand-800 hover:decoration-brand-600 ${FOCUS_RING} rounded`}
      >
        <InfoIcon className="h-4 w-4 shrink-0" />
        What these numbers can&rsquo;t say
      </button>
      <ModalDialog open={open} onClose={() => setOpen(false)} title={LIMITS_TITLE} keepMounted wide>
        <h2 ref={headingRef} tabIndex={-1} className="mb-4 pr-8 text-xl font-bold text-neutral-900 focus:outline-none">
          {LIMITS_TITLE}
        </h2>
        <ul className="list-disc space-y-2 pl-5 leading-relaxed text-neutral-600">
          <li>
            They measure the distance between the news and one written definition of what matters, applied by an AI. The criteria are public on the{' '}
            <Link to="/methodology" className={TEXT_LINK}>
              methodology page
            </Link>
            .
          </li>
          <li>The AI makes mistakes. It over-rates war and geopolitics and under-rates domestic policy.</li>
          <li>
            The {findings.feeds} feeds were picked for global coverage, with many from Asia, Africa and the Middle East. They are not the news as a whole.
          </li>
          <li>
            How much gets published is partly a setting: the AI publishes the better half of the articles it rates at least {findings.publishMinRating} out of
            10 after a full read.
          </li>
          <li>Only May to November is complete, because older articles are deleted each month.</li>
          <li>Nothing here says what people read, only what outlets published.</li>
        </ul>
      </ModalDialog>
    </>
  )
}

interface Bar extends FeedYield {
  /** The all-feeds reference bar, drawn neutral among the feeds. */
  overall?: boolean
}

function FeedChart({ findings }: { findings: Findings }) {
  const captionId = `${useId().replace(/:/g, '')}-caption`
  const caption = `Share of each feed's articles the AI published, ${findings.period}:`
  const feeds = [...findings.feedYields].sort((a, b) => a.percent - b.percent)
  const overall: Bar = { name: `All ${findings.feeds} feeds`, percent: findings.publishedPercent, overall: true }
  const bars: Bar[] = [...feeds.filter(f => f.percent <= overall.percent), overall, ...feeds.filter(f => f.percent > overall.percent)]
  const max = Math.max(...bars.map(b => b.percent))

  return (
    <figure aria-labelledby={captionId}>
      <figcaption id={captionId} className={`${TEXT} mb-4`}>
        {caption}
      </figcaption>
      {/* The bars grow from the left, one after another, as the chart scrolls into view (`.reveal-bar`) */}
      <Reveal ariaHidden className="space-y-3 sm:space-y-2">
        {bars.map((bar, i) => (
          <div key={bar.name} data-bar={bar.name} className="grid gap-x-3 gap-y-0.5 sm:grid-cols-[13rem_1fr] sm:items-center">
            <div className={`text-sm leading-snug sm:text-right ${bar.overall ? 'font-bold text-neutral-900' : 'text-neutral-700'}`}>{bar.name}</div>
            <div className="flex items-center gap-2">
              {/* Scaled so the longest bar leaves room for its value; the value always sits outside the bar, legible however short it is */}
              <div
                className={`reveal-bar h-5 shrink-0 rounded-r ${bar.overall ? 'bg-neutral-500' : 'bg-brand-600'}`}
                style={{ width: `max(3px, calc((100% - 3.5rem) * ${(bar.percent / max).toFixed(4)}))`, '--bar-index': i } as CSSProperties}
              />
              <span className="text-sm font-bold tabular-nums text-neutral-900">{percentText(bar.percent)}</span>
            </div>
          </div>
        ))}
      </Reveal>
      {/* A table is sized to its content whatever its width says, so the 1px box is a wrapper */}
      <div className="sr-only">
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              <th scope="col">Feed</th>
              <th scope="col">Share published</th>
            </tr>
          </thead>
          <tbody>
            {feeds.map(feed => (
              <tr key={feed.name}>
                <th scope="row">{feed.name}</th>
                <td>{percentText(feed.percent)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{overall.name}</th>
              <td>{percentText(overall.percent)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </figure>
  )
}

export default function YearFindings({ findings }: { findings: Findings }) {
  const { min, max } = findings.monthlyRange
  return (
    <section
      id="year-findings"
      aria-labelledby="year-findings-heading"
      className="scroll-mt-6 rounded-2xl border border-neutral-200 bg-neutral-50 px-4 py-8 sm:px-8 sm:py-10 lg:px-12"
    >
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-700">The numbers behind the selection</p>
      <h2 id="year-findings-heading" className="mb-4 mt-2 text-3xl font-bold leading-tight text-neutral-900 md:text-4xl">
        What the AI read to find them
      </h2>
      <p className={`${TEXT} text-lg`}>
        From {findings.period}, the AI looked at {formatCount(findings.articles)} articles from {findings.feeds} news feeds. It found about one in{' '}
        {findings.publishedOneIn} important enough to publish.
      </p>
      <StatTiles findings={findings} />
      <p className={`${TEXT} mt-6`}>
        The share hardly moved: between {percentText(min)} and {percentText(max)} in every month, and {percentText(findings.medianFeedPercent)} at the typical
        feed.
      </p>

      <h3 className={SUBHEADING}>Some outlets yield far more than others</h3>
      <FeedChart findings={findings} />
      <p className={`${TEXT} mt-5`}>{findings.feedNote}</p>
    </section>
  )
}
