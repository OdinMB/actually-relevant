import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { adminApi } from '../lib/admin-api'
import { useToast } from '../components/ui/Toast'

/*
 * The glossary in the admin (`.context/glossary.md`, "Admin"): every written entry with what its checks
 * found, one entry's judged stories, and the two removals. A removal re-reads both.
 */

const KEY = ['glossary-admin'] as const

export function useGlossaryAdmin() {
  return useQuery({ queryKey: KEY, queryFn: () => adminApi.glossary.get() })
}

export function useGlossaryMatches(entryId: string | null) {
  return useQuery({ queryKey: [...KEY, 'matches', entryId], queryFn: () => adminApi.glossary.matches(entryId!), enabled: !!entryId })
}

export function useGlossaryRemoval() {
  const queryClient = useQueryClient()
  const { toast } = useToast()
  return useMutation({
    mutationFn: (target: { kind: 'entry' | 'match'; id: string }) =>
      target.kind === 'entry' ? adminApi.glossary.removeEntry(target.id) : adminApi.glossary.removeMatch(target.id),
    onSuccess: (_r, target) => {
      toast('success', target.kind === 'entry' ? 'Entry removed' : 'Removed from that story')
      void queryClient.invalidateQueries({ queryKey: KEY })
    },
    onError: err => toast('error', err instanceof Error ? err.message : 'The removal failed'),
  })
}
