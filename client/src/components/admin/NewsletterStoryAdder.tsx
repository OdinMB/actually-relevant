import { useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adminApi } from '../../lib/admin-api'
import { getTopLevelIssue } from '../../lib/issues'
import { formatShortDate } from '../../lib/constants'
import { Button } from '../ui/Button'

const PAGE_SIZE = 10
const INPUT = 'rounded-md border border-neutral-300 px-2 py-1 text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500'

export type AddTarget = 'longlist' | 'selection'

interface NewsletterStoryAdderProps {
  /** The issue's longlist and selection, so a story already on one says so */
  storyIds: string[]
  selectedStoryIds: string[]
  onAdd: (storyId: string, target: AddTarget) => void
  disabled?: boolean
}

/**
 * Adding specific stories to an issue: a search over every published story, whenever found, most
 * relevant first, each with "Add to longlist" and "Add to selection" (`.context/newsletter-podcast.md`,
 * "Story selection"). Nothing is searched until a search is sent.
 */
export function NewsletterStoryAdder({ storyIds, selectedStoryIds, onAdd, disabled }: NewsletterStoryAdderProps) {
  const [text, setText] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const results = useQuery({
    queryKey: ['stories', 'newsletter-adder', search, page],
    queryFn: () => adminApi.stories.list({ status: 'published', search, sort: 'rating_desc', page, pageSize: PAGE_SIZE }),
    enabled: search.length > 0,
  })
  const onLonglist = new Set(storyIds)
  const onSelection = new Set(selectedStoryIds)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setSearch(text.trim())
    setPage(1)
  }

  const data = results.data
  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <section aria-labelledby="nl-add-heading" className="bg-white rounded-lg border border-neutral-200 p-4 space-y-3">
      <div>
        <h3 id="nl-add-heading" className="text-sm font-semibold text-neutral-900">
          Add specific stories
        </h3>
        <p className="text-xs text-neutral-600 mt-1">Search every published story, whenever it was found. Most relevant first.</p>
      </div>
      <form onSubmit={submit} className="flex gap-2" role="search" aria-labelledby="nl-add-heading">
        <label htmlFor="nl-add-search" className="sr-only">
          Search published stories
        </label>
        <input
          id="nl-add-search"
          type="search"
          value={text}
          onChange={e => setText(e.target.value)}
          placeholder="Words in the title or summary"
          className={`${INPUT} flex-1`}
        />
        <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()}>
          Search
        </Button>
      </form>

      {results.isLoading && <p className="text-sm text-neutral-500">Searching...</p>}
      {results.isError && (
        <p role="alert" className="text-sm text-red-700">
          The search failed.
        </p>
      )}
      {data && data.data.length === 0 && <p className="text-sm italic text-neutral-500">No published story matches.</p>}
      {data && data.data.length > 0 && (
        <>
          <ul className="divide-y divide-neutral-100 rounded-lg border border-neutral-200" aria-label="Matching stories">
            {data.data.map(story => {
              const topic = getTopLevelIssue(story)?.name
              const inSelection = onSelection.has(story.id)
              const inLonglist = onLonglist.has(story.id)
              return (
                <li key={story.id} className="flex flex-wrap items-center gap-2 px-3 py-2 text-sm">
                  <div className="flex-1 min-w-[12rem]">
                    <div className="font-medium text-neutral-900">{story.title || story.sourceTitle}</div>
                    <div className="text-xs text-neutral-500">
                      {[topic, story.relevance != null ? `rating ${story.relevance}` : null, formatShortDate(story.dateCrawled)].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  {inSelection ? (
                    <span className="text-xs text-neutral-500">Selected</span>
                  ) : (
                    <>
                      <Button size="sm" variant="ghost" onClick={() => onAdd(story.id, 'longlist')} disabled={disabled || inLonglist}>
                        {inLonglist ? 'On longlist' : 'Add to longlist'}
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => onAdd(story.id, 'selection')} disabled={disabled}>
                        Add to selection
                      </Button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
          {totalPages > 1 && (
            <div className="flex items-center gap-2 text-sm text-neutral-600">
              <Button size="sm" variant="ghost" onClick={() => setPage(page - 1)} disabled={page <= 1}>
                Previous
              </Button>
              <span>
                Page {page} of {totalPages} ({data.total} stories)
              </span>
              <Button size="sm" variant="ghost" onClick={() => setPage(page + 1)} disabled={page >= totalPages}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  )
}
