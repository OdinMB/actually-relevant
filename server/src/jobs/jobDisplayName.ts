/** "Research Stories" for `research_stories`, as the admin shows a job: the server keeps no display names of its own. */
export const jobDisplayName = (jobName: string): string =>
  jobName
    .split('_')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

/** The spending scope of research an editor starts from a story (no job's run). */
export const EDITOR_RESEARCH = 'editor_research'
/** The spending scope of every job together. */
export const ALL_SPEND = 'all'
/** A spending scope that is no job: its warning level and its push name it by these. */
export type SpendScope = typeof EDITOR_RESEARCH | typeof ALL_SPEND

/** A spending scope as its warning names it: the total, an editor's research, or the job. */
export const spendScopeName = (scope: string): string =>
  scope === ALL_SPEND ? 'Spending' : scope === EDITOR_RESEARCH ? 'Research started by an editor' : jobDisplayName(scope)
