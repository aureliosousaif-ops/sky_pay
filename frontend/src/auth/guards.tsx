import { Navigate, Outlet, useLocation } from 'react-router'

import { FullPageLoader } from '@/components/states'

import { useAuth } from './AuthProvider'

export function RequireCustomer() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  if (!user) return <Navigate to={`/entrar?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!user.is_customer) return <Navigate to={user.is_panel_user ? '/admin' : '/'} replace />
  return <Outlet />
}

export function RequirePanel() {
  const { user, loading } = useAuth()
  const location = useLocation()
  if (loading) return <FullPageLoader />
  if (!user) return <Navigate to={`/entrar?next=${encodeURIComponent(location.pathname)}`} replace />
  if (!user.is_panel_user) return <Navigate to="/cliente" replace />
  return <Outlet />
}

export function RequirePerm({ perm, children }: { perm: string; children: React.ReactNode }) {
  const { can } = useAuth()
  if (!can(perm))
    return (
      <div className="sky-card p-8 text-center">
        <p className="font-heading text-lg">Acesso restrito</p>
        <p className="mt-1 text-sm text-muted-foreground">Seu perfil não tem permissão para este módulo.</p>
      </div>
    )
  return <>{children}</>
}
