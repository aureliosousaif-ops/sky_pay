import { toast } from 'sonner'

import { ApiError } from '@/lib/api'

export function toastError(error: unknown) {
  toast.error(error instanceof ApiError ? error.message : 'Algo deu errado. Tente novamente.')
}
