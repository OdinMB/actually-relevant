import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi, ApiError, type PushDelivery, type PushPriority } from '../lib/admin-api'

const PUSH_KEY = ['admin', 'noticePush'] as const

/** The push settings page's data: status and every kind. Admins only, so a 403 is final, not retried. */
export function useNoticePush() {
  return useQuery({
    queryKey: PUSH_KEY,
    queryFn: () => adminApi.noticePush.get(),
    retry: (failures, err) => !(err instanceof ApiError && err.status === 403) && failures < 1,
  })
}

/** Save one kind's push setting, then reload the page's data. */
export function useUpdateNoticeKind() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ kind, enabled, priority, delivery }: { kind: string; enabled: boolean; priority: PushPriority; delivery: PushDelivery }) =>
      adminApi.noticePush.updateKind(kind, { enabled, priority, delivery }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: PUSH_KEY }),
  })
}

/** Send a test push; afterwards the status may show its failure. */
export function useSendTestPush() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => adminApi.noticePush.test(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: PUSH_KEY }),
  })
}
