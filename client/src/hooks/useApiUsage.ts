import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { adminApi } from '../lib/admin-api'

/** Outside calls of the public API and widget views over the last `days` UTC days. */
export function useApiUsage(days: number) {
  return useQuery({
    queryKey: ['apiUsage', days],
    queryFn: () => adminApi.apiUsage(days),
    placeholderData: keepPreviousData,
  })
}
