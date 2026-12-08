import { Link } from 'react-router-dom'
import type { GlossarySource, PublicGlossaryEntry } from '@shared/types'
import { FOCUS_RING, TEXT_LINK } from '../../lib/control-classes'
import { isHttpUrl } from '../../lib/urls'
import AiBadge from '../ai/AiBadge'
import AiText from '../ai/AiText'
import { AI_DISCLOSURE_COPY } from '../ai/aiDisclosureCopy'
import { checkedLine, glossaryPath, storiesLine } from './glossaryCopy'

/*
 * A glossary entry (`.context/glossary.md`, "Public"): the AI label, its checked sentences, the
 * sources they cite, when it was checked, how many stories it explains, and the ongoing story whose
 * timeline holds most of them. Beside a story (`StoryGlossary`) each entry is a card that links its
 * page; on that page (`GlossaryPage`) the same parts make its body. The headword and sentences are
 * AI-written and marked `data-ai-generated`.
 */

const label = AI_DISCLOSURE_COPY.glossaryLabel

/** "Researched and written by [AI]." The badge stands between lead and tail and is the label's only "AI". */
export function GlossaryLabel({ className = '' }: { className?: string }) {
  return (
    <p className={`text-sm text-neutral-600 ${className}`.trim()}>
      {label.lead} <AiBadge accessibleName={AI_DISCLOSURE_COPY.badgeText} className="align-middle text-neutral-700" />
      {label.tail}
    </p>
  )
}

/** The sentences, each followed by the numbers of the sources it cites. */
export function GlossarySentences({ entry, className = '' }: { entry: Pick<PublicGlossaryEntry, 'sentences' | 'sources'>; className?: string }) {
  const numberOf = new Map(entry.sources.map((s, i) => [s.id, i + 1]))
  return (
    <AiText as="p" className={`leading-relaxed text-neutral-800 ${className}`.trim()} field="sentences">
      {entry.sentences.map((s, i) => {
        const cited = s.sourceIds.flatMap(id => (numberOf.has(id) ? [numberOf.get(id)!] : []))
        return (
          <span key={i}>
            {i > 0 && ' '}
            {s.text}
            {cited.length > 0 && <sup className="ml-0.5 text-[0.7em] text-neutral-500">{cited.join(',')}</sup>}
          </span>
        )
      })}
    </AiText>
  )
}

function SourceItem({ source, n }: { source: GlossarySource; n: number }) {
  const linked = isHttpUrl(source.url)
  return (
    <li className="text-sm leading-relaxed text-neutral-600">
      <span className="mr-1 text-neutral-500">{n}.</span>
      <span className="font-semibold text-neutral-800">{source.outlet}</span>
      {' · '}
      {linked ? (
        <a href={source.url} target="_blank" rel="noopener noreferrer" className={TEXT_LINK}>
          {source.title || source.url}
        </a>
      ) : (
        source.title
      )}
    </li>
  )
}

/** The sources the sentences cite, numbered as the sentences cite them. */
export function GlossarySources({ sources, className = '' }: { sources: GlossarySource[]; className?: string }) {
  if (sources.length === 0) return null
  return (
    <ol className={`space-y-1 ${className}`.trim()} aria-label="Sources">
      {sources.map((s, i) => (
        <SourceItem key={s.id} source={s} n={i + 1} />
      ))}
    </ol>
  )
}

/** "Checked Dec 2026 · Explains 3 stories", then the ongoing story's timeline when there is one. */
export function GlossaryMeta({ entry, className = '' }: { entry: Pick<PublicGlossaryEntry, 'checkedAt' | 'stories' | 'timeline'>; className?: string }) {
  return (
    <div className={`text-sm text-neutral-600 ${className}`.trim()}>
      <p>
        {checkedLine(entry.checkedAt)} · {storiesLine(entry.stories)}
      </p>
      {entry.timeline && (
        <p className="mt-1">
          Timeline:{' '}
          <AiText
            as={Link}
            to={`/ongoing/${encodeURIComponent(entry.timeline.slug)}`}
            className={TEXT_LINK}
            field="overview"
            badge
            badgeClassName="mr-1 align-middle"
          >
            {entry.timeline.title}
          </AiText>
        </p>
      )}
    </div>
  )
}

/** One entry beside a story: a card with its headword, label, sentences, sources and meta, linking its page. */
export function GlossaryCard({ entry }: { entry: PublicGlossaryEntry }) {
  return (
    <article className="rounded-lg border border-neutral-200 bg-white p-5" aria-labelledby={`glossary-${entry.slug}`}>
      <AiText as="h3" id={`glossary-${entry.slug}`} className="text-lg font-bold text-neutral-900" field="headword">
        {entry.headword}
      </AiText>
      <GlossaryLabel className="mb-3" />
      <GlossarySentences entry={entry} />
      <GlossarySources sources={entry.sources} className="mt-3" />
      <GlossaryMeta entry={entry} className="mt-3" />
      <p className="mt-3 text-sm">
        <Link to={glossaryPath(entry.slug)} className={`font-semibold text-brand-700 hover:text-brand-800 ${FOCUS_RING} rounded`}>
          The stories it explains<span className="sr-only">: {entry.headword}</span> &rarr;
        </Link>
      </p>
    </article>
  )
}

/** The glossary entries shown beside a story, after its body; nothing while there are none or the glossary is off. */
export function StoryGlossary({ entries, className = '' }: { entries: PublicGlossaryEntry[] | undefined; className?: string }) {
  if (!entries || entries.length === 0) return null
  return (
    <section aria-labelledby="story-glossary-heading" className={className}>
      <h2 id="story-glossary-heading" className="ruled-heading mb-6 !text-sm !tracking-wider">
        Glossary
      </h2>
      <div className="space-y-4">
        {entries.map(entry => (
          <GlossaryCard key={entry.slug} entry={entry} />
        ))}
      </div>
    </section>
  )
}
