import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Helmet } from 'react-helmet-async'
import { adminTitle } from '../../lib/adminTitle'
import type { AdminGlossaryEntry, GlossaryEntryStatus } from '@shared/types'
import { useGlossaryAdmin, useGlossaryMatches, useGlossaryRemoval } from '../../hooks/useGlossaryAdmin'
import { PageHeader } from '../../components/ui/PageHeader'
import { LoadingSpinner } from '../../components/ui/LoadingSpinner'
import { ErrorState } from '../../components/ui/ErrorState'
import { EmptyState } from '../../components/ui/EmptyState'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { ConfirmDialog } from '../../components/ui/ConfirmDialog'
import { formatShortDate, type BadgeVariant } from '../../lib/constants'
import { FOCUS_RING } from '../../lib/control-classes'

/*
 * `/admin/glossary` (`.context/glossary.md`, "Admin"): every entry the job wrote, newest first, with
 * its status, how often it helps where it matches, what its checks dropped, and its stories. Nothing
 * here waits on an editor; removing an entry or one of its matches is after the fact and final. The
 * open entry is in the address (`?open=<id>`).
 */

const STATUS: Record<GlossaryEntryStatus, { label: string; variant: BadgeVariant }> = {
  active: { label: 'Shown', variant: 'green' },
  too_few: { label: 'Too few sentences', variant: 'yellow' },
  retired: { label: 'Retired', variant: 'gray' },
  removed: { label: 'Removed', variant: 'red' },
}

const count = (n: number, one: string, many: string) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`

const VERDICTS = { helps: 'Helps', passing: 'In passing', wrong_sense: 'Other sense' } as const

function Matches({ entry }: { entry: AdminGlossaryEntry }) {
  const matches = useGlossaryMatches(entry.id)
  const removal = useGlossaryRemoval()
  if (matches.isLoading) return <LoadingSpinner />
  if (matches.error) return <ErrorState message="Failed to load the stories" onRetry={() => matches.refetch()} />
  if (!matches.data?.length) return <p className="text-sm text-neutral-500">Not judged beside any story yet.</p>
  return (
    <ul className="divide-y divide-neutral-100 text-sm">
      {matches.data.map(m => (
        <li key={m.id} className="flex items-center justify-between gap-3 py-2">
          <span className="min-w-0">
            {m.storySlug ? (
              <Link to={`/stories/${encodeURIComponent(m.storySlug)}`} className={`text-neutral-900 hover:text-brand-800 ${FOCUS_RING} rounded`}>
                {m.storyTitle}
              </Link>
            ) : (
              m.storyTitle
            )}
            <span className="ml-2 text-neutral-500">
              {VERDICTS[m.verdict]} · found by {m.via === 'text' ? 'its text' : 'its named terms'} · {formatShortDate(m.judgedAt)}
              {m.removedAt && ' · removed'}
            </span>
          </span>
          {m.verdict === 'helps' && !m.removedAt && entry.status === 'active' && (
            <Button size="sm" variant="secondary" loading={removal.isPending} onClick={() => removal.mutate({ kind: 'match', id: m.id })}>
              Remove from this story
            </Button>
          )}
        </li>
      ))}
    </ul>
  )
}

function EntryDetail({ entry, onRemove }: { entry: AdminGlossaryEntry; onRemove: () => void }) {
  return (
    <div className="space-y-4 border-t border-neutral-100 px-4 py-4">
      {entry.why && <p className="text-sm text-neutral-600">{entry.why}</p>}
      <div>
        <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Drafted sentences</h3>
        <ul className="space-y-1 text-sm">
          {entry.drafted.map((s, i) => (
            <li key={i} className={s.kept ? 'text-neutral-800' : 'text-neutral-500 line-through'}>
              {s.text}
              {!s.kept && s.problems.length > 0 && <span className="ml-2 no-underline text-red-700">({s.problems.join('; ')})</span>}
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Sources</h3>
        <ul className="space-y-1 text-sm">
          {entry.sources.map(s => (
            <li key={s.id}>
              {s.id} · {s.outlet} ·{' '}
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-brand-700 underline">
                {s.title || s.url}
              </a>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-bold uppercase tracking-wider text-neutral-500">Stories</h3>
        <Matches entry={entry} />
      </div>
      <p className="text-xs text-neutral-500">
        Written by {entry.writerModel} · ${entry.costUsd.toFixed(3)}
        {entry.aliases.length > 0 && ` · also called ${entry.aliases.join(', ')}`}
      </p>
      {entry.status !== 'removed' && (
        <Button variant="danger" size="sm" onClick={onRemove}>
          Remove entry
        </Button>
      )}
    </div>
  )
}

export default function GlossaryAdminPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const open = searchParams.get('open')
  const query = useGlossaryAdmin()
  const removal = useGlossaryRemoval()
  const [removing, setRemoving] = useState<AdminGlossaryEntry | null>(null)

  const toggle = (id: string) => {
    const next = new URLSearchParams(searchParams)
    if (open === id) next.delete('open')
    else next.set('open', id)
    setSearchParams(next, { replace: true })
  }

  const data = query.data
  return (
    <>
      <Helmet>
        <title>{adminTitle('Glossary')}</title>
      </Helmet>
      <PageHeader
        title="Glossary"
        description="Entries the Build Glossary step wrote and placed beside stories by itself. Remove one, or one of its stories, if it is wrong."
      />
      {data && !data.on && (
        <p className="mb-4 rounded-md bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          The glossary is switched off: readers see no entry, and the step writes nothing. Switch on Build Glossary on the{' '}
          <Link to="/admin/jobs" className="underline">
            Jobs page
          </Link>
          .
        </p>
      )}
      {query.isLoading && (
        <div className="flex justify-center py-12">
          <LoadingSpinner />
        </div>
      )}
      {query.error && <ErrorState message="Failed to load the glossary" onRetry={() => query.refetch()} />}
      {data && (
        <p className="mb-4 text-sm text-neutral-600">
          {count(data.storiesNamed, 'story', 'stories')} named · {count(data.terms, 'term', 'terms')} waiting for enough stories ·{' '}
          {count(data.entries.filter(e => e.status === 'active').length, 'entry', 'entries')} shown
        </p>
      )}
      {data && data.entries.length === 0 && (
        <EmptyState title="No entries yet" description="Entries appear once a term reaches three stories within 90 days." />
      )}
      {data && data.entries.length > 0 && (
        <ul className="divide-y divide-neutral-200 rounded-lg border border-neutral-200 bg-white">
          {data.entries.map(entry => (
            <li key={entry.id}>
              <button
                type="button"
                onClick={() => toggle(entry.id)}
                aria-expanded={open === entry.id}
                className={`flex w-full flex-wrap items-center gap-3 px-4 py-3 text-left hover:bg-neutral-50 ${FOCUS_RING}`}
              >
                <span className="font-semibold text-neutral-900">{entry.headword}</span>
                <Badge variant={STATUS[entry.status].variant}>{STATUS[entry.status].label}</Badge>
                <span className="text-sm text-neutral-500">
                  Helps {entry.helps} of {entry.judged} · {entry.sentences.length} sentences · checked {formatShortDate(entry.checkedAt)}
                </span>
              </button>
              {open === entry.id && <EntryDetail entry={entry} onRemove={() => setRemoving(entry)} />}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={removing !== null}
        onClose={() => setRemoving(null)}
        onConfirm={() => {
          if (removing) removal.mutate({ kind: 'entry', id: removing.id }, { onSettled: () => setRemoving(null) })
        }}
        title={`Remove “${removing?.headword ?? ''}”?`}
        description="Readers no longer see it anywhere, and the step never writes it again."
        confirmLabel="Remove"
        variant="danger"
        loading={removal.isPending}
      />
    </>
  )
}
