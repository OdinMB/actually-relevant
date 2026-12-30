import StoryCardSkeleton from './StoryCardSkeleton'

/** One chapter's placeholder: its numbered heading over a rule, then the lead card beside two smaller ones. */
function ChapterSkeleton() {
  return (
    <div className="mt-20">
      <div className="mb-8 flex items-end justify-between gap-4 border-b-2 border-neutral-200 pb-4">
        <div className="flex items-end gap-4">
          <div className="h-14 w-16 rounded bg-neutral-200" />
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-neutral-100" />
            <div className="h-8 w-56 max-w-full rounded bg-neutral-200" />
          </div>
        </div>
        <div className="h-4 w-24 rounded bg-neutral-100" />
      </div>
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-7">
          <StoryCardSkeleton variant="featured" />
        </div>
        <div className="grid gap-5 md:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
          <StoryCardSkeleton variant="equal" />
          <StoryCardSkeleton variant="equal" />
        </div>
      </div>
    </div>
  )
}

/**
 * The year in review's stories while they load, under the page's own opening: the story of the year and
 * the first two chapters. Takes data attributes, such as the prerenderer's content wait
 * (`prerenderWaitProps`, lib/loadState.ts); a build whose API does not answer bakes this.
 */
export default function YearInReviewSkeleton(attributes: Partial<Record<`data-${string}`, string>>) {
  return (
    <div className="animate-pulse" {...attributes}>
      <div className="mt-14 md:mt-20">
        <div className="mb-3 h-3 w-24 rounded bg-neutral-100" />
        <div className="mb-8 h-9 w-96 max-w-full rounded bg-neutral-200" />
        <div className="h-72 rounded-2xl border border-neutral-200 bg-neutral-50 md:h-80" />
      </div>
      <ChapterSkeleton />
      <ChapterSkeleton />
    </div>
  )
}
