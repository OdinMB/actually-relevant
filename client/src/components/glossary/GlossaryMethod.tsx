import { useGlossaryOn } from '../../hooks/usePublicGlossary'
import { AI_DISCLOSURE_COPY } from '../ai/aiDisclosureCopy'

/**
 * The methodology page's "Glossary" section (`.context/glossary.md`, "Public"). It describes what the
 * `build_glossary` step does, so it shows only while the glossary is switched on (`useGlossaryOn`,
 * never while prerendering): switching the step on needs no change here. The label it quotes is
 * `AI_DISCLOSURE_COPY.glossaryLabel`. Wording pending owner approval (2026-12-03).
 */
export default function GlossaryMethod() {
  if (!useGlossaryOn()) return null
  const { lead, tail } = AI_DISCLOSURE_COPY.glossaryLabel
  return (
    <>
      <h2 className="section-heading mt-10">Glossary</h2>
      <p>
        Some stories come with short explanations of terms that keep coming up in the news. AI writes them from reliable sources, and we show only sentences
        those sources back up. Each one carries the label &quot;{lead} AI{tail}&quot;
      </p>
    </>
  )
}
