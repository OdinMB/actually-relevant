import StoryCardSkeleton from './StoryCardSkeleton'

/** One area's placeholder: its heading row, then six equal cards (one column on phones, three from lg). */
function GroupSkeleton() {
  return (
    <div className="mt-12">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div className="h-7 w-48 rounded bg-neutral-200" />
        <div className="h-4 w-24 rounded bg-neutral-100" />
      </div>
      <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }, (_, i) => (
          <StoryCardSkeleton key={i} variant="equal" />
        ))}
      </div>
    </div>
  )
}

/**
 * The year in review's stories while they load, under the page's own heading and intro: the top story
 * and the first two areas. Takes data attributes, such as the prerenderer's content wait
 * (`prerenderWaitProps`, lib/loadState.ts); a build whose API does not answer bakes this.
 */
export default function YearInReviewSkeleton(attributes: Partial<Record<`data-${string}`, string>>) {
  return (
    <div className="animate-pulse" {...attributes}>
      <div className="mt-10 mb-4 h-7 w-72 max-w-full rounded bg-neutral-200" />
      <StoryCardSkeleton variant="horizontal" />
      <GroupSkeleton />
      <GroupSkeleton />
    </div>
  )
}
