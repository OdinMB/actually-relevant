/**
 * Skeleton placeholder for `/ongoing` (OverviewsIndexPage) while its list loads: the title and intro,
 * "Most active now" as one large card beside two small ones, and the first group of "Also developing".
 * Matches their sizes to prevent CLS.
 */
export default function OngoingIndexSkeleton() {
  return (
    <div className="page-section-wide animate-pulse" aria-hidden="true">
      <div className="mx-auto mb-4 h-10 w-72 rounded bg-neutral-300 md:h-12" />
      <div className="mx-auto mb-10 h-6 w-full max-w-2xl rounded bg-neutral-200 md:mb-14" />
      <div className="mx-auto mb-5 h-4 w-40 rounded bg-neutral-200" />
      <div className="mb-16 grid gap-4 lg:grid-cols-3 lg:grid-rows-2">
        <div className="h-80 rounded-lg bg-neutral-100 lg:col-span-2 lg:row-span-2 lg:h-auto" />
        <div className="h-56 rounded-lg bg-neutral-100" />
        <div className="h-56 rounded-lg bg-neutral-100" />
      </div>
      <div className="mb-8 h-8 w-56 rounded bg-neutral-300" />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <div key={i} className="h-48 rounded-r-lg border-l-4 border-neutral-200 bg-neutral-100" />
        ))}
      </div>
    </div>
  )
}
