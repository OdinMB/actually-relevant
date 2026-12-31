import type { NewsletterLonglistOptions, NewsletterSelectOptions } from '@shared/types'

/**
 * The newsletter admin's Generate Longlist and Select Stories forms, and the options each sends
 * (`.context/newsletter-podcast.md`, "Story selection"). Pure, so the forms' rules are tested here.
 */

export type LonglistPeriod = 'week' | 'last30' | 'thisYear' | 'lastYear' | 'any' | 'custom'

export interface LonglistForm {
  period: LonglistPeriod
  /** YYYY-MM-DD, for `custom` */
  from: string
  to: string
  issueId: string
  search: string
  /** '' for any rating */
  minRelevance: string
  upliftingOnly: boolean
}

export const DEFAULT_LONGLIST_FORM: LonglistForm = { period: 'week', from: '', to: '', issueId: '', search: '', minRelevance: '', upliftingOnly: false }

const DAY_MS = 24 * 60 * 60 * 1000
const startOfDay = (day: string) => `${day}T00:00:00.000Z`
const endOfDay = (day: string) => `${day}T23:59:59.999Z`

/** The dates a period stands for, as whole UTC days; none for the weekly window. */
function periodDates(form: LonglistForm, today: Date): Pick<NewsletterLonglistOptions, 'crawledAfter' | 'crawledBefore' | 'anyDate'> {
  const year = today.getUTCFullYear()
  switch (form.period) {
    case 'week':
      return {}
    case 'any':
      return { anyDate: true }
    case 'last30':
      return { crawledAfter: startOfDay(new Date(today.getTime() - 30 * DAY_MS).toISOString().slice(0, 10)) }
    case 'thisYear':
      return { crawledAfter: startOfDay(`${year}-01-01`) }
    case 'lastYear':
      return { crawledAfter: startOfDay(`${year - 1}-01-01`), crawledBefore: endOfDay(`${year - 1}-12-31`) }
    case 'custom':
      return { ...(form.from ? { crawledAfter: startOfDay(form.from) } : {}), ...(form.to ? { crawledBefore: endOfDay(form.to) } : {}) }
  }
}

/** The options the form sends: only those set, so an untouched form asks for the weekly longlist. */
export function longlistOptions(form: LonglistForm, today: Date): NewsletterLonglistOptions {
  const search = form.search.trim()
  return {
    ...periodDates(form, today),
    ...(form.issueId ? { issueId: form.issueId } : {}),
    ...(search ? { search } : {}),
    ...(form.minRelevance ? { minRelevance: Number(form.minRelevance) } : {}),
    ...(form.upliftingOnly ? { upliftingOnly: true } : {}),
  }
}

/** Why the form cannot be sent, or null. */
export function longlistFormError(form: LonglistForm): string | null {
  if (form.period === 'custom' && form.from && form.to && form.from > form.to) return 'The start date is after the end date.'
  return null
}

/** The toast after a longlist: its size, and how many matched when it kept only the most relevant. */
export function longlistText({ storyIds, matched }: { storyIds: string[]; matched: number }): string {
  const kept = storyIds.length
  if (matched > kept) return `Longlist: the ${kept} most relevant of ${matched} matching stories`
  return `Longlist: ${kept} ${kept === 1 ? 'story' : 'stories'}`
}

export type SelectMode = 'weekly' | 'perTopic' | 'total'

export interface SelectForm {
  mode: SelectMode
  count: string
  brief: string
}

export const DEFAULT_SELECT_FORM: SelectForm = { mode: 'weekly', count: '', brief: '' }

/** The options the form sends; the weekly mode with no brief sends none, so the selection is the weekly one. */
export function selectOptions(form: SelectForm): NewsletterSelectOptions {
  const brief = form.brief.trim()
  const count = Number(form.count)
  return {
    ...(form.mode === 'perTopic' ? { perTopic: count } : {}),
    ...(form.mode === 'total' ? { total: count } : {}),
    ...(brief ? { brief } : {}),
  }
}

/** Why the form cannot be sent, or null: a count must be a whole number within the server's bounds. */
export function selectFormError(form: SelectForm, limits: { maxPerTopic: number; maxTotal: number; maxBriefChars: number }): string | null {
  if (form.mode !== 'weekly') {
    const count = Number(form.count)
    const max = form.mode === 'perTopic' ? limits.maxPerTopic : limits.maxTotal
    if (!form.count.trim() || !Number.isInteger(count) || count < 1 || count > max) return `Enter a whole number from 1 to ${max}.`
  }
  if (form.brief.trim().length > limits.maxBriefChars) return `The brief can have at most ${limits.maxBriefChars} characters.`
  return null
}
