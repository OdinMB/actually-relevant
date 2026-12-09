import { useQuery, keepPreviousData } from '@tanstack/react-query'
import type { NewsletterEdition } from '@shared/types'
import { publicApi } from '../lib/api'
import { isPrerendering } from '../lib/renderComplete'

/**
 * One page of published newsletter issues, newest first: both editions', or only `edition`'s. Never
 * asked for while prerendering, so no static HTML (the /newsletter list) keeps a dated issue.
 */
export function useNewsletterArchive(page: number, edition?: NewsletterEdition) {
  return useQuery({
    queryKey: ['public-newsletter-archive', page, edition ?? 'all'],
    queryFn: () => publicApi.newsletterArchive(page, edition),
    placeholderData: keepPreviousData,
    staleTime: 5 * 60 * 1000,
    enabled: !isPrerendering(),
  })
}

/** One published issue's web edition. */
export function useNewsletterIssue(slug: string) {
  return useQuery({
    queryKey: ['public-newsletter-issue', slug],
    queryFn: () => publicApi.newsletterIssue(slug),
    enabled: !!slug,
    staleTime: 5 * 60 * 1000,
    retry: false,
  })
}
