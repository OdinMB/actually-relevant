/**
 * The synthetic data set's issues under a site profile's topics (`shared/site-profile.json`): which
 * issues are written, and which issue each made-up feed and story is filed under. The set is written
 * for this site's topics, its "slots"; under a profile with other topics the slots' feeds and stories
 * go to those topics (`topicsBySlot`), so a fork's demo shows a homepage section for each of them.
 * Under this site's profile every slot keeps its own issues and the rows are what they were before.
 */

export interface IssueSeed {
  slug: string
  name: string
  description: string
}

export type ChildIssueSeed = IssueSeed & { parent: string }

export interface SiteTopic {
  slug: string
  name: string
}

/** This site's top-level issue slugs and names (the client keys colors, routes and the homepage on them), with made-up text. */
const TOP_LEVEL_ISSUES: IssueSeed[] = [
  { slug: 'human-development', name: 'Human Development', description: "People's access to health, education, income and basic rights." },
  { slug: 'planet-climate', name: 'Planet & Climate', description: 'Climate change, ecosystems and the natural systems everyone depends on.' },
  { slug: 'existential-threats', name: 'Existential Threats', description: 'Risks that could end or permanently cripple human civilization.' },
  { slug: 'science-technology', name: 'Science & Technology', description: 'Discoveries and inventions that change what humanity can do.' },
  { slug: 'general-news', name: 'General News', description: "Stories that don't fit into any other category." },
]

/** The catch-all issue: always written, beside the profile's topics or as one of them, and never handed to another topic. */
const SPARE = 'general-news'

const CHILD_ISSUES: ChildIssueSeed[] = [
  { slug: 'artificial-intelligence', name: 'Artificial Intelligence', parent: 'existential-threats', description: 'Risks from advanced AI systems.' },
  { slug: 'nuclear-war', name: '(Nuclear) War', parent: 'existential-threats', description: 'Nuclear weapons and large-scale war.' },
  { slug: 'pandemics', name: 'Pandemics', parent: 'existential-threats', description: 'Natural and accidental pandemics.' },
  { slug: 'bioterrorism-and-bioweapons', name: 'Bioterrorism and Bioweapons', parent: 'existential-threats', description: 'Deliberate biological threats.' },
  { slug: 'natural-catastrophes', name: 'Natural Catastrophes', parent: 'existential-threats', description: 'Asteroids, supervolcanoes and solar storms.' },
  {
    slug: 'global-governance-failure',
    name: 'Global Governance Failure',
    parent: 'existential-threats',
    description: 'Breakdowns in international cooperation.',
  },
]

/**
 * For each slot (and the spare, which always stays itself), the topics its feeds and stories are
 * dealt out over. A slot that is a topic keeps it. While the topics that are no slot ("new" topics)
 * are no more than the slots that are no topic ("open" slots), each open slot takes one new topic in
 * turn, or, with no new topic, one of all topics in turn. With more new topics than that, the new
 * topics are dealt over all slots, the open ones first, and a slot that is a topic shares its stories
 * with the new topics it was dealt.
 */
export function topicsBySlot(slots: readonly string[], spare: string, topics: readonly string[]): Map<string, string[]> {
  const result = new Map<string, string[]>([[spare, [spare]]])
  const kept = slots.filter(slot => topics.includes(slot))
  const open = slots.filter(slot => !topics.includes(slot))
  const newTopics = topics.filter(topic => topic !== spare && !slots.includes(topic))

  if (newTopics.length <= open.length) {
    for (const slot of kept) result.set(slot, [slot])
    const targets = newTopics.length > 0 ? newTopics : topics
    open.forEach((slot, i) => result.set(slot, [targets[i % targets.length]!]))
    return result
  }
  const order = [...open, ...kept]
  order.forEach((slot, i) => result.set(slot, [...(kept.includes(slot) ? [slot] : []), ...newTopics.filter((_, j) => j % order.length === i)]))
  return result
}

export interface SyntheticIssues {
  /** The profile's topics in its order, then the spare when it is not one of them. */
  topLevel: IssueSeed[]
  /** Sub-issues of the slots that are topics. */
  children: ChildIssueSeed[]
  /** `items` with each `issue` (a slug of this site's taxonomy) replaced by the issue it is filed under; a slot shared by several topics deals its items out in turn. */
  refile<T extends { issue: string }>(items: readonly T[]): T[]
  topLevelOf(slug: string): string
  nameOf(slug: string): string
}

/** The data set's issues under `topics` (`config.site.topics`). */
export function syntheticIssues(topics: readonly SiteTopic[]): SyntheticIssues {
  const known = new Map(TOP_LEVEL_ISSUES.map(issue => [issue.slug, issue]))
  const bySlot = topicsBySlot(
    TOP_LEVEL_ISSUES.map(issue => issue.slug).filter(slug => slug !== SPARE),
    SPARE,
    topics.map(topic => topic.slug),
  )
  const keeps = (slot: string) => bySlot.get(slot)!.includes(slot)

  const topLevel: IssueSeed[] = [
    ...topics.map(topic => ({
      slug: topic.slug,
      name: topic.name,
      description: known.get(topic.slug)?.description ?? `Made-up stories filed under ${topic.name}.`,
    })),
    ...(topics.some(topic => topic.slug === SPARE) ? [] : [known.get(SPARE)!]),
  ]
  // A sub-issue whose slug is one of the profile's topics is left out: that topic is the issue
  const topicSlugs = new Set(topics.map(topic => topic.slug))
  const children = CHILD_ISSUES.filter(child => keeps(child.parent) && !topicSlugs.has(child.slug))
  const parentOf = new Map(children.map(child => [child.slug, child.parent]))
  const names = new Map([...topLevel, ...children].map(issue => [issue.slug, issue.name]))
  const slotOf = (slug: string) => CHILD_ISSUES.find(child => child.slug === slug)?.parent ?? slug

  return {
    topLevel,
    children,
    refile<T extends { issue: string }>(items: readonly T[]): T[] {
      const dealt = new Map<string, number>()
      return items.map(item => {
        const slot = slotOf(item.issue)
        const targets = bySlot.get(slot)!
        const n = dealt.get(slot) ?? 0
        dealt.set(slot, n + 1)
        const target = targets[n % targets.length]!
        // A story dealt to its own slot keeps its issue, a sub-issue included
        return target === slot ? item : { ...item, issue: target }
      })
    },
    topLevelOf: slug => parentOf.get(slug) ?? slug,
    nameOf: slug => names.get(slug)!,
  }
}
