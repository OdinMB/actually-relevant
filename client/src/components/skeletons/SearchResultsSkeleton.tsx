/**
 * Skeleton placeholder for the SearchPage results: the count and sort row, then six lines of the results
 * list (the day, then the story behind its section's bar), shaped as `StoryCard`'s `result` variant.
 */
export default function SearchResultsSkeleton() {
  return (
    <div aria-hidden="true" className="animate-pulse">
      <div className="flex items-center justify-between gap-3">
        <div className="h-4 w-20 rounded bg-neutral-200" />
        <div className="h-8 w-44 rounded-full bg-neutral-100" />
      </div>
      <div className="mt-5">
        {[1, 2, 3, 4, 5, 6].map(i => (
          <div
            key={i}
            className="grid grid-cols-[3.25rem_minmax(0,1fr)] gap-x-3 border-t border-neutral-100 py-4 md:grid-cols-[4.5rem_minmax(0,1fr)] md:gap-x-4"
          >
            <div className="mt-1 h-4 w-10 rounded bg-neutral-200" />
            <div className="space-y-2 border-l-[3px] border-neutral-200 pl-4">
              <div className="h-3 w-24 rounded bg-neutral-200" />
              <div className="h-5 w-4/5 rounded bg-neutral-200" />
              <div className="h-3 w-32 rounded bg-neutral-100" />
              <div className="h-3 w-full rounded bg-neutral-100" />
              <div className="h-3 w-2/3 rounded bg-neutral-100" />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
