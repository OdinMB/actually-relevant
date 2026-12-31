import { useState, type FormEvent, type ReactNode } from 'react'
import { Description, Dialog, DialogPanel, DialogTitle } from '@headlessui/react'
import type { NewsletterEdition, NewsletterLonglistOptions, NewsletterSelectOptions } from '@shared/types'
import choiceLimits from '@shared/newsletterChoiceLimits.json'
import { BRAND } from '../../config'
import { useIssues } from '../../hooks/useIssues'
import {
  DEFAULT_LONGLIST_FORM,
  DEFAULT_SELECT_FORM,
  longlistFormError,
  longlistOptions,
  selectFormError,
  selectOptions,
  type LonglistForm,
  type LonglistPeriod,
  type SelectForm,
  type SelectMode,
} from '../../lib/newsletterStoryOptions'
import { Button } from '../ui/Button'

const INPUT = 'rounded-md border border-neutral-300 px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500'
const LABEL = 'text-xs font-medium text-neutral-700'

const PERIODS: { value: LonglistPeriod; label: string }[] = [
  { value: 'week', label: 'The last week (as the weekly issue)' },
  { value: 'last30', label: 'The last 30 days' },
  { value: 'thisYear', label: 'This year so far' },
  { value: 'lastYear', label: 'Last year' },
  { value: 'any', label: 'Any time' },
  { value: 'custom', label: 'Dates of my choice' },
]

const RATINGS = ['6', '7', '8', '9']

interface OptionsDialogProps {
  open: boolean
  onClose: () => void
  title: string
  description: string
  submitLabel: string
  error: string | null
  onSubmit: () => void
  children: ReactNode
}

function OptionsDialog({ open, onClose, title, description, submitLabel, error, onSubmit, children }: OptionsDialogProps) {
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!error) onSubmit()
  }
  return (
    <Dialog open={open} onClose={onClose} className="relative z-50">
      <div className="fixed inset-0 bg-black/30" aria-hidden="true" />
      <div className="fixed inset-0 flex items-center justify-center p-4">
        <DialogPanel className="mx-auto max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg bg-white p-6 shadow-xl">
          <DialogTitle className="text-base font-semibold text-neutral-900">{title}</DialogTitle>
          <Description className="mt-1 text-sm text-neutral-600">{description}</Description>
          <form onSubmit={submit} className="mt-4 space-y-4">
            {children}
            {error && (
              <p role="alert" className="text-sm text-red-700">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={!!error}>
                {submitLabel}
              </Button>
            </div>
          </form>
        </DialogPanel>
      </div>
    </Dialog>
  )
}

/** The topic filter; mounted only while the dialog is open, so the topics load only then. */
function TopicSelect({ value, onChange }: { value: string; onChange: (issueId: string) => void }) {
  const issues = useIssues()
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor="longlist-topic" className={LABEL}>
        Topic
      </label>
      <select id="longlist-topic" value={value} onChange={e => onChange(e.target.value)} className={INPUT}>
        <option value="">All topics</option>
        {(issues.data ?? []).map(issue => (
          <option key={issue.id} value={issue.id}>
            {issue.parent ? `${issue.parent.name}: ${issue.name}` : issue.name}
          </option>
        ))}
      </select>
    </div>
  )
}

interface LonglistDialogProps {
  open: boolean
  onClose: () => void
  edition: NewsletterEdition
  onGenerate: (options: NewsletterLonglistOptions) => void
}

/**
 * Generate Longlist's options: when the stories were found, a topic, a search, a minimum rating and,
 * for a full issue, uplifting stories only. Untouched, it asks for the weekly longlist.
 */
export function LonglistDialog({ open, onClose, edition, onGenerate }: LonglistDialogProps) {
  const [form, setForm] = useState<LonglistForm>(DEFAULT_LONGLIST_FORM)
  const set = (change: Partial<LonglistForm>) => setForm({ ...form, ...change })
  const uplifting = edition === 'uplifting'

  return (
    <OptionsDialog
      open={open}
      onClose={onClose}
      title="Generate longlist"
      description={`Replaces the longlist with the published stories that match.${uplifting ? ` For ${BRAND.upliftingEdition}, only uplifting stories no other of its issues carries.` : ''} At most ${choiceLimits.maxLonglist} stories are kept, the most relevant.`}
      submitLabel="Generate"
      error={longlistFormError(form)}
      onSubmit={() => onGenerate(longlistOptions(form, new Date()))}
    >
      <fieldset>
        <legend className="text-sm font-medium text-neutral-900">Stories found in</legend>
        <div className="mt-2 space-y-1">
          {PERIODS.map(option => (
            <label key={option.value} className="flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="radio"
                name="longlist-period"
                value={option.value}
                checked={form.period === option.value}
                onChange={() => set({ period: option.value })}
                className="accent-brand-600"
              />
              {option.label}
            </label>
          ))}
        </div>
        {form.period === 'custom' && (
          <div className="mt-2 flex flex-wrap gap-3 pl-6">
            <div className="flex flex-col gap-1">
              <label htmlFor="longlist-from" className={LABEL}>
                From
              </label>
              <input id="longlist-from" type="date" value={form.from} onChange={e => set({ from: e.target.value })} className={INPUT} />
            </div>
            <div className="flex flex-col gap-1">
              <label htmlFor="longlist-to" className={LABEL}>
                Until
              </label>
              <input id="longlist-to" type="date" value={form.to} onChange={e => set({ to: e.target.value })} className={INPUT} />
            </div>
          </div>
        )}
      </fieldset>

      <div className="flex flex-wrap gap-3">
        <TopicSelect value={form.issueId} onChange={issueId => set({ issueId })} />
        <div className="flex flex-col gap-1">
          <label htmlFor="longlist-rating" className={LABEL}>
            Relevance rating
          </label>
          <select id="longlist-rating" value={form.minRelevance} onChange={e => set({ minRelevance: e.target.value })} className={INPUT}>
            <option value="">Any</option>
            {RATINGS.map(rating => (
              <option key={rating} value={rating}>
                {rating} or higher
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-1 min-w-[10rem] flex-col gap-1">
          <label htmlFor="longlist-search" className={LABEL}>
            Search
          </label>
          <input id="longlist-search" type="search" value={form.search} onChange={e => set({ search: e.target.value })} className={INPUT} />
        </div>
      </div>

      {!uplifting && (
        <label className="flex items-center gap-2 text-sm text-neutral-700">
          <input type="checkbox" checked={form.upliftingOnly} onChange={e => set({ upliftingOnly: e.target.checked })} className="accent-brand-600" />
          Uplifting stories only
        </label>
      )}
    </OptionsDialog>
  )
}

interface SelectDialogProps {
  open: boolean
  onClose: () => void
  edition: NewsletterEdition
  onSelect: (options: NewsletterSelectOptions) => void
}

/**
 * Select Stories' options: how many stories (as the weekly issue, per topic, or in total) and a brief
 * the AI follows. Untouched, it asks for the weekly selection.
 */
export function SelectDialog({ open, onClose, edition, onSelect }: SelectDialogProps) {
  const [form, setForm] = useState<SelectForm>(DEFAULT_SELECT_FORM)
  const set = (change: Partial<SelectForm>) => setForm({ ...form, ...change })
  const uplifting = edition === 'uplifting'
  const modes: { value: SelectMode; label: string }[] = [
    { value: 'weekly', label: uplifting ? 'As the weekly issue' : 'As the weekly issue (a set number per topic)' },
    ...(uplifting ? [] : [{ value: 'perTopic' as const, label: 'A number per topic' }]),
    { value: 'total', label: 'A number in total' },
  ]

  return (
    <OptionsDialog
      open={open}
      onClose={onClose}
      title="Select stories"
      description="The AI picks the shortlist from the longlist, replacing the stories selected so far."
      submitLabel="Select"
      error={selectFormError(form, choiceLimits)}
      onSubmit={() => onSelect(selectOptions(form))}
    >
      <fieldset>
        <legend className="text-sm font-medium text-neutral-900">How many stories</legend>
        <div className="mt-2 space-y-1">
          {modes.map(option => (
            <label key={option.value} className="flex items-center gap-2 text-sm text-neutral-700">
              <input
                type="radio"
                name="select-mode"
                value={option.value}
                checked={form.mode === option.value}
                onChange={() => set({ mode: option.value })}
                className="accent-brand-600"
              />
              {option.label}
            </label>
          ))}
        </div>
        {form.mode !== 'weekly' && (
          <div className="mt-2 flex flex-col gap-1 pl-6">
            <label htmlFor="select-count" className={LABEL}>
              {form.mode === 'perTopic' ? 'Stories per topic' : 'Stories in total'}
            </label>
            <input
              id="select-count"
              type="number"
              min={1}
              max={form.mode === 'perTopic' ? choiceLimits.maxPerTopic : choiceLimits.maxTotal}
              value={form.count}
              onChange={e => set({ count: e.target.value })}
              className={`${INPUT} w-24`}
            />
          </div>
        )}
      </fieldset>

      <div className="flex flex-col gap-1">
        <label htmlFor="select-brief" className="text-sm font-medium text-neutral-900">
          Brief for the AI (optional)
        </label>
        <textarea
          id="select-brief"
          rows={3}
          maxLength={choiceLimits.maxBriefChars}
          value={form.brief}
          onChange={e => set({ brief: e.target.value })}
          aria-describedby="select-brief-hint"
          className={INPUT}
        />
        <p id="select-brief-hint" className="text-xs text-neutral-500">
          What this issue is for, in your words, such as &quot;The year in review: the stories that mattered most, spread over the months.&quot; The AI follows
          it over its usual criteria.{uplifting ? ' It is used only when the longlist has more stories than the issue takes.' : ''}
        </p>
      </div>
    </OptionsDialog>
  )
}
