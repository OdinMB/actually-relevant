import type { ResearchedBackgroundItem } from '@shared/types'
import AiText from '../ai/AiText'
import type { SourcesById } from './Citation'
import { CitedSentences } from './CitedText'

/**
 * A researched story's "Background" section (`.context/research-passes.md`, "Background"): up to
 * three short items a research pass wrote from its checked facts, each its subject as a lead-in and
 * its sentences with their source numbers. Part of the researched article, so the article's
 * "Researched and written by AI" label covers it and no badge of its own is shown. Nothing renders
 * when the pass kept no item.
 */
export function StoryBackground({ items, sources, accentColor }: { items: ResearchedBackgroundItem[]; sources: SourcesById; accentColor: string }) {
  if (items.length === 0) return null
  return (
    <AiText as="section" className="mb-10" field="research" aria-labelledby="story-background-heading">
      <h2 id="story-background-heading" className="ruled-heading mb-6 !text-sm !tracking-wider">
        <span className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: accentColor }} aria-hidden="true" />
          Background
        </span>
      </h2>
      <div className="prose">
        {items.map((item, i) => (
          <p key={i}>
            <strong className="font-semibold text-neutral-800">{item.subject}.</strong> <CitedSentences items={[item]} sources={sources} />
          </p>
        ))}
      </div>
    </AiText>
  )
}
