import { useQueryClient } from '@tanstack/react-query'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

import { api, refreshSession, setAccessToken } from '@/lib/api'
import type { Me } from '@/lib/types'

type AuthState = {
  user: Me | null
  loading: boolean
  login: (email: string, password: string) => Promise<Me>
  register: (data: { full_name: string; email: string; password: string; document?: string; phone?: string }) => Promise<Me>
  logout: () => Promise<void>
  can: (perm: string) => boolean
}

const AuthContext = createContext<AuthState | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Me | null>(null)
  const [loading, setLoading] = useState(true)
  const queryClient = useQueryClient()

  useEffect(() => {
    let active = true
    refreshSession()
      .then(async (token) => {
        if (token && active) setUser(await api<Me>('/api/auth/me/'))
      })
      .catch(() => undefined)
      .finally(() => active && setLoading(false))
    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (email: string, password: string) => {
    const data = await api<{ access: string; user: Me }>('/api/auth/login/', { method: 'POST', body: { email, password }, auth: false })
    setAccessToken(data.access)
    setUser(data.user)
    return data.user
  }, [])

  const register = useCallback<AuthState['register']>(async (payload) => {
    const data = await api<{ access: string; user: Me }>('/api/auth/register/', { method: 'POST', body: payload, auth: false })
    setAccessToken(data.access)
    setUser(data.user)
    return data.user
  }, [])

  const logout = useCallback(async () => {
    await api('/api/auth/logout/', { method: 'POST', auth: false }).catch(() => undefined)
    setAccessToken(null)
    setUser(null)
    queryClient.clear()
  }, [queryClient])

  const can = useCallback((perm: string) => !!user?.permissions.includes(perm), [user])

  const value = useMemo(() => ({ user, loading, login, register, logout, can }), [user, loading, login, register, logout, can])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth fora do AuthProvider')
  return ctx
}
