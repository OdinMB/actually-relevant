import type { Issue } from '@shared/types'
import { issueTree } from '../../lib/issues'

/**
 * The issue export of the Issues page: every issue with the texts that decide which stories the
 * pipeline keeps and how the issue's public page reads, for an AI agent that reviews them and
 * suggests edits the owner pastes into the issue's edit form (`.context/admin-dashboard.md`,
 * "Issue export").
 */

/** What the export needs of an issue: the admin list's fields. */
export type ExportableIssue = Pick<
  Issue,
  | 'id'
  | 'name'
  | 'slug'
  | 'parentId'
  | 'description'
  | 'promptFactors'
  | 'promptAntifactors'
  | 'promptRatings'
  | 'minPreRating'
  | 'intro'
  | 'evaluationIntro'
  | 'evaluationCriteria'
  | 'makeADifference'
  | 'publishedStoryCount'
  | 'sourceNames'
>

export interface IssueExportIssue {
  slug: string
  name: string
  /** For a sub-issue, its parent's slug. */
  parent: string | null
  publishedStoryCount: number | null
  /** The names of the issue's active feeds. */
  sources: string[]
  /** Each field under the label it has on the issue's edit form. */
  fields: {
    description: string
    relevanceFactors: string
    antifactors: string
    ratingGuidelines: string
    minPreRating: number | null
    introduction: string
    evaluationIntroduction: string
    evaluationCriteria: string[]
    makeADifference: { label: string; url: string }[]
  }
}

export interface IssueExport {
  exportedAt: string
  /** Top-level issues by name, each followed by its sub-issues by name. */
  issues: IssueExportIssue[]
}

function exportIssue(issue: ExportableIssue, parentSlug: string | null): IssueExportIssue {
  return {
    slug: issue.slug,
    name: issue.name,
    parent: parentSlug,
    publishedStoryCount: issue.publishedStoryCount ?? null,
    sources: issue.sourceNames,
    fields: {
      description: issue.description,
      relevanceFactors: issue.promptFactors,
      antifactors: issue.promptAntifactors,
      ratingGuidelines: issue.promptRatings,
      minPreRating: issue.minPreRating,
      introduction: issue.intro,
      evaluationIntroduction: issue.evaluationIntro,
      evaluationCriteria: issue.evaluationCriteria,
      makeADifference: issue.makeADifference,
    },
  }
}

export function buildIssueExport(issues: ExportableIssue[], now: Date): IssueExport {
  return {
    exportedAt: now.toISOString(),
    issues: issueTree(issues).flatMap(({ parent, children }) => [exportIssue(parent, null), ...children.map(child => exportIssue(child, parent.slug))]),
  }
}

/** `issues-YYYY-MM-DD.json`, dated in local time. */
export function issueExportFileName(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return `issues-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.json`
}

/**
 * For an agent that reviews each issue's texts against the stories the site publishes and misses,
 * and hands back edits as whole field texts, ready to paste into the edit form.
 */
export function buildReviewIssuesPrompt(issues: ExportableIssue[], now: Date): string {
  const data = buildIssueExport(issues, now)
  return [
    `You are reviewing the issues of Actually Relevant, a news site that crawls RSS feeds and uses AI to rate how relevant each article is to humanity. An issue is one of the site's topic areas; there are ${data.issues.length}, some of them sub-issues of another. The owner exported every issue's texts. Find where those texts make the site keep the wrong stories, miss important ones or describe the issue poorly to readers, and suggest edits. The owner pastes each edit into the issue's edit form in the admin by hand.`,
    '',
    'HOW THE SITE USES EACH FIELD',
    '- "description": shown to the model that screens every crawled article, which files the article under the issue whose name and description fit it best and rates it from 1 to 10 on a scale that is the same for every issue. A vague or overlapping description files articles under the wrong issue.',
    '- "minPreRating": the screening rating an article needs to go on to the full assessment. Null means the site default of 5. A higher number keeps fewer of the issue\'s articles, a lower one more.',
    '- "relevanceFactors", "antifactors" and "ratingGuidelines": given to the model that assesses each screened article in full and rates it. They decide which articles reach readers and how high they rank. They are not used in the screening.',
    '- "introduction", "evaluationIntroduction", "evaluationCriteria" and "makeADifference" (links to organizations working on the issue): shown to readers on the issue\'s public page.',
    '',
    'HOW TO INVESTIGATE',
    '- Read the issue pages on https://actuallyrelevant.news/issues/<slug> and the published stories through the public API: https://api.actuallyrelevant.news/api/stories?issueSlug=<slug> (no key needed; "publishedSince" and "minRelevance" filter it).',
    '- Compare with what reputable outlets reported on each issue in recent months. Look for important developments the site never published, and for published stories that are rated higher than they deserve.',
    '- Trace each gap to a field: an article filed under the wrong issue points to the descriptions, an important story rated low points to the rating guidelines or the factors, a gap that starts at screening may point to "minPreRating".',
    '- A missed story may also lie outside the texts: the site can only rate what its feeds deliver, and "sources" lists each issue\'s active feeds. Say so when a gap needs a new source rather than an edit.',
    '',
    'RULES',
    '- Suggest an edit only where you found evidence, and name it: the stories, dates and links that show the problem.',
    "- Leave the slugs and names as they are: they are in the public page addresses and the stories' records.",
    '- Every change to the screening or rating texts shifts the ratings of every later story in that issue. Keep such edits few and targeted, and say what you expect each to change.',
    '- Write in American English, with at most one em dash per paragraph.',
    '',
    'WHAT TO HAND BACK',
    '- For each issue you would change: its name and slug, then each field to change under its label on the edit form (Description, Min Pre-Rating, Relevance Factors, Antifactors, Rating Guidelines, Introduction, Evaluation Introduction, Evaluation Criteria, Make a Difference Links). Give the whole new text of the field as one block the owner can paste over the old one, never a fragment or a diff, then the reason and the evidence.',
    '- Issues that need no change: list them by name in one line.',
    '- A short report first: the main problems you found, across issues, and which of them an edit cannot fix.',
    '',
    'EXPORT',
    JSON.stringify(data, null, 2),
  ].join('\n')
}
