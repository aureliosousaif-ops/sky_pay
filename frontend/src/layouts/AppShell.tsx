import { LogOut, Menu, MoreHorizontal, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { useAuth } from '@/auth/AuthProvider'
import { Logo } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { usePublicConfig } from '@/lib/queries'
import { cn } from '@/lib/utils'

export type NavItem = { to: string; label: string; icon: LucideIcon; perm?: string; end?: boolean; group?: string }

export function AppShell({ items, areaLabel }: { items: NavItem[]; areaLabel: string }) {
  const { user, logout, can } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [open, setOpen] = useState(false)
  const visible = items.filter((i) => !i.perm || can(i.perm))
  const current = [...visible].sort((a, b) => b.to.length - a.to.length).find((i) => (i.end ? location.pathname === i.to : location.pathname.startsWith(i.to)))

  // Agrupa preservando a ordem da lista.
  const groups: { name?: string; items: NavItem[] }[] = []
  for (const item of visible) {
    const last = groups.at(-1)
    if (last && last.name === item.group) last.items.push(item)
    else groups.push({ name: item.group, items: [item] })
  }

  const nav = (
    <nav className="flex flex-col gap-5" aria-label={areaLabel}>
      {groups.map((g, gi) => (
        <div key={g.name ?? gi}>
          {g.name && <p className="mb-1.5 px-3 text-[11px] font-medium text-muted-foreground/70">{g.name}</p>}
          <div className="flex flex-col gap-0.5">
            {g.items.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={() => setOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'group relative flex min-h-10 items-center gap-3 rounded-lg px-3 text-[13px] text-sidebar-foreground/70 transition-colors hover:bg-sidebar-accent/70 hover:text-sidebar-foreground focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold',
                    isActive && 'bg-sidebar-accent text-sidebar-foreground',
                  )
                }
              >
                {({ isActive }) => (
                  <>
                    <span aria-hidden className={cn('absolute top-2 bottom-2 left-0 w-px rounded-full bg-transparent', isActive && 'bg-gold shadow-[0_0_10px_var(--gold)]')} />
                    <item.icon className={cn('size-4 shrink-0 opacity-70', isActive && 'text-gold opacity-100')} />
                    {item.label}
                  </>
                )}
              </NavLink>
            ))}
          </div>
        </div>
      ))}
    </nav>
  )

  const initials = (user?.full_name || user?.email || '?').trim().slice(0, 1).toUpperCase()
  const footer = (
    <div className="flex items-center gap-3 border-t border-sidebar-border p-3">
      <span className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-sidebar-accent font-heading text-sm font-semibold">{initials}</span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user?.full_name || 'Administrador'}</p>
        <p className="truncate text-xs text-muted-foreground">{user?.email}</p>
      </div>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Sair"
        title="Sair"
        onClick={async () => {
          await logout()
          navigate('/entrar')
        }}
      >
        <LogOut />
      </Button>
    </div>
  )

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[248px_1fr]">
      <aside className="sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link to="/" aria-label="Início"><Logo /></Link>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2">{nav}</div>
        {footer}
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/80 px-4 backdrop-blur-md sm:px-6 lg:h-16 lg:px-8">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir menu" className="-ml-2 lg:hidden"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col bg-sidebar p-0">
              <SheetTitle className="flex h-14 items-center px-5"><Logo /></SheetTitle>
              <div className="flex-1 overflow-y-auto px-3 py-2">{nav}</div>
              {footer}
            </SheetContent>
          </Sheet>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-muted-foreground">
              <span className="hidden sm:inline">{areaLabel} / </span>
              <span className="text-foreground">{current?.label ?? ''}</span>
            </p>
          </div>
          <SystemStatus />
        </header>
        <main className="mx-auto w-full max-w-7xl px-4 pt-6 pb-28 sm:px-6 lg:px-8 lg:py-8">
          <Outlet />
        </main>
        <MobileTabs items={visible.slice(0, 4)} onMore={() => setOpen(true)} />
      </div>
    </div>
  )
}

/** Celular: os destinos mais usados ao alcance do polegar; o resto fica em "Mais". */
function MobileTabs({ items, onMore }: { items: NavItem[]; onMore: () => void }) {
  const tab = 'flex min-h-14 flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold'
  return (
    <nav
      aria-label="Atalhos"
      className="fixed inset-x-0 bottom-0 z-30 flex border-t border-border bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      {items.map((item) => (
        <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => cn(tab, isActive && 'text-foreground')}>
          {({ isActive }) => (
            <>
              <item.icon className={cn('size-5', isActive && 'text-gold')} />
              <span className="max-w-full truncate px-1">{item.label}</span>
            </>
          )}
        </NavLink>
      ))}
      <button type="button" onClick={onMore} className={tab}>
        <MoreHorizontal className="size-5" />
        Mais
      </button>
    </nav>
  )
}

/** Estado do recebimento: o que o administrador precisa saber antes de cobrar. */
function SystemStatus() {
  const { can } = useAuth()
  const { data: config, isError } = usePublicConfig()
  if (!can('integration.manage')) return null
  if (isError) return <StatusPill tone="danger" label="Sem conexão" />
  if (!config) return null
  if (!config.mp_public_key) return <StatusPill tone="warn" label="Mercado Pago não configurado" to="/admin/mercado-pago" />
  if (config.environment === 'sandbox') return <StatusPill tone="warn" label="Modo de teste" to="/admin/mercado-pago" />
  return <StatusPill tone="live" label="Recebendo pagamentos" />
}

function StatusPill({ tone, label, to }: { tone: 'live' | 'warn' | 'danger'; label: string; to?: string }) {
  const dot = { live: 'bg-success', warn: 'bg-warning', danger: 'bg-destructive' }[tone]
  const body = (
    <span className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-card/60 px-3 font-mono text-[11px] text-muted-foreground">
      <span className="relative flex size-2">
        {tone === 'live' && <span className={cn('absolute inline-flex size-full animate-ping rounded-full opacity-60 motion-reduce:hidden', dot)} />}
        <span className={cn('relative inline-flex size-2 rounded-full', dot)} />
      </span>
      <span className="hidden sm:inline">{label}</span>
      <span className="sr-only sm:hidden">{label}</span>
    </span>
  )
  return to ? <Link to={to} className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">{body}</Link> : body
}
