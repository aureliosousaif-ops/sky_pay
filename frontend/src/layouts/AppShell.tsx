import { LogOut, Menu, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router'

import { useAuth } from '@/auth/AuthProvider'
import { Logo } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { usePublicConfig } from '@/lib/queries'
import { cn } from '@/lib/utils'

export type NavItem = { to: string; label: string; icon: LucideIcon; perm?: string; end?: boolean }

export function AppShell({ items, areaLabel }: { items: NavItem[]; areaLabel: string }) {
  const { user, logout, can } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const visible = items.filter((i) => !i.perm || can(i.perm))
  const { data: config } = usePublicConfig()
  const testMode = config?.environment === 'sandbox' && can('integration.manage')

  const nav = (
    <nav className="flex flex-col gap-0.5" aria-label={areaLabel}>
      {visible.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          end={item.end}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cn(
              'flex min-h-10 items-center gap-3 rounded-xl px-3 text-[13px] tracking-[0.01em] text-sidebar-foreground/75 transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground',
              isActive && 'bg-sidebar-accent font-medium text-sidebar-accent-foreground shadow-[inset_2px_0_0_var(--gold)]',
            )
          }
        >
          <item.icon className="size-4 shrink-0" />
          {item.label}
        </NavLink>
      ))}
    </nav>
  )

  const footer = (
    <div className="border-t border-sidebar-border p-3">
      <p className="truncate px-2 text-sm font-medium">{user?.full_name || user?.email}</p>
      <p className="truncate px-2 text-xs text-muted-foreground">{user?.email}</p>
      <Button
        variant="ghost"
        className="mt-2 w-full justify-start"
        onClick={async () => {
          await logout()
          navigate('/entrar')
        }}
      >
        <LogOut /> Sair
      </Button>
    </div>
  )

  return (
    <div className="min-h-svh lg:grid lg:grid-cols-[260px_1fr]">
      <aside className="sticky top-0 hidden h-svh flex-col border-r border-sidebar-border bg-sidebar lg:flex">
        <div className="flex h-16 items-center px-5">
          <Link to="/" aria-label="Início"><Logo /></Link>
        </div>
        <p className="px-5 pb-3 text-xs text-muted-foreground">{areaLabel}</p>
        <div className="flex-1 overflow-y-auto px-3">{nav}</div>
        {footer}
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-border bg-background/85 px-4 backdrop-blur lg:hidden">
          <Logo />
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="Abrir menu"><Menu /></Button>
            </SheetTrigger>
            <SheetContent side="left" className="flex w-72 flex-col bg-sidebar p-0">
              <SheetTitle className="px-5 pt-5 text-xs font-normal text-muted-foreground">{areaLabel}</SheetTitle>
              <div className="flex-1 overflow-y-auto px-3 py-3">{nav}</div>
              {footer}
            </SheetContent>
          </Sheet>
        </header>
        {testMode && (
          <div className="border-b border-gold/20 bg-gold/[0.05] px-4 py-2 text-center text-xs text-gold">
            Mercado Pago em modo de teste: os clientes ainda não conseguem pagar de verdade.{' '}
            <Link to="/admin/mercado-pago" className="underline underline-offset-4">Ativar produção</Link>
          </div>
        )}
        <main className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}
