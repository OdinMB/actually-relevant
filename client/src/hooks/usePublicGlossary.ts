import { useQuery } from '@tanstack/react-query'
import { isNotFound, publicApi } from '../lib/api'
import { isPrerendering } from '../lib/renderComplete'

/*
 * The glossary for readers (`.context/glossary.md`, "Public"). While it is switched off the list says
 * `on: false`, every entry page is a 404 and no story has entries, so nothing of it shows.
 */

/** The entries shown beside a story. Never retried, and never holds the page back: a failure shows none. */
export function useStoryGlossary(slug: string | undefined) {
  return useQuery({
    queryKey: ['story-glossary', slug],
    queryFn: () => publicApi.stories.glossary(slug!),
    enabled: !!slug && !isPrerendering(),
    staleTime: 60 * 1000,
    retry: false,
  })
}

/** The `/glossary` index: whether the glossary is on, and its entries by headword. */
export function usePublicGlossary() {
  return useQuery({
    queryKey: ['public-glossary'],
    queryFn: () => publicApi.glossary.list(),
    staleTime: 5 * 60 * 1000,
    enabled: !isPrerendering(),
    retry: false,
  })
}

/** Whether the glossary is switched on, from the index's `on` (false while loading, on a failure and while prerendering). */
export function useGlossaryOn(): boolean {
  return usePublicGlossary().data?.on === true
}

/** One entry's page; a 404 (switched off, or not shown) is never retried. */
export function usePublicGlossaryEntry(slug: string) {
  return useQuery({
    queryKey: ['public-glossary-entry', slug],
    queryFn: () => publicApi.glossary.get(slug),
    enabled: !!slug,
    staleTime: 60 * 1000,
    retry: (failures, error) => !isNotFound(error) && failures < 1,
  })
}
