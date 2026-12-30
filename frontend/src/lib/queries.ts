import { useQuery } from '@tanstack/react-query'

import { api } from './api'
import type { PublicConfig } from './types'

export function usePublicConfig() {
  return useQuery({
    queryKey: ['public-config'],
    queryFn: () => api<PublicConfig>('/api/public/config/', { auth: false }),
    staleTime: 5 * 60_000,
  })
}
