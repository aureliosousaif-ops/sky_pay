import { Menu } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'

import { useAuth } from '@/auth/AuthProvider'
import { Logo } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/', label: 'Início', end: true },
  { to: '/suporte', label: 'Suporte' },
]

export function PublicLayout() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const accountHref = user ? (user.is_panel_user ? '/admin' : '/cliente') : '/entrar'
  const accountLabel = user ? 'Minha área' : 'Entrar'
  const focus = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold'

  return (
    <div className="flex min-h-svh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2">
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-5 sm:pt-4">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 md:grid md:grid-cols-[1fr_auto_1fr]">
          <Link to="/" aria-label="SKY TECH PAY, início" className={cn('shrink-0 justify-self-start rounded-md', focus)}>
            <Logo />
          </Link>
          <div className="hidden h-14 items-center justify-self-center rounded-full border border-white/10 bg-[#0b0e11]/80 p-2 shadow-[0_10px_40px_-12px_rgba(0,0,0,0.8),inset_0_1px_0_rgba(255,255,255,0.05)] backdrop-blur-xl md:flex">
          <nav className="flex items-center gap-0.5 px-1" aria-label="Principal">
            {NAV.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  cn("relative rounded-md px-4 py-2 text-[13px] text-muted-foreground transition-colors after:absolute after:inset-x-0 after:-bottom-[9px] after:mx-auto after:h-[2px] after:w-0 after:rounded-full after:bg-gold after:shadow-[0_0_10px_rgba(230,199,123,0.9)] after:transition-[width] after:duration-300 hover:text-foreground hover:after:w-3 motion-reduce:after:transition-none", focus, isActive && 'text-foreground after:w-5 hover:after:w-5')
                }
              >
                {item.label}
              </NavLink>
            ))}
            <a href="https://skytechbr.vercel.app/" target="_blank" rel="noreferrer noopener" className={cn('rounded-md px-4 py-2 text-[13px] text-muted-foreground transition-colors hover:text-foreground', focus)}>
              Site SKY TECH<span className="sr-only"> (abre em outra aba)</span>
            </a>
          </nav>
          </div>
          <div className="flex items-center gap-2 justify-self-end">
            <Link to={accountHref} className={cn('hidden h-10 shrink-0 items-center whitespace-nowrap rounded-full border border-white/12 bg-[#0b0e11]/70 px-5 text-[13px] text-foreground backdrop-blur-xl transition-colors hover:border-white/30 sm:inline-flex', focus)}>
              {accountLabel}
            </Link>
            <Button asChild className="h-10 px-4 sm:px-5">
              <Link to="/consultar">Pagar<span className="hidden sm:inline">&nbsp;cobrança</span></Link>
            </Button>
            <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="rounded-full md:hidden" aria-label="Abrir menu">
                  <Menu />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-72 p-6">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                <nav className="mt-10 flex flex-col gap-1" aria-label="Menu móvel">
                  {NAV.map((item) => (
                    <NavLink key={item.to} to={item.to} end={item.end} onClick={() => setOpen(false)} className={({ isActive }) => cn('flex min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground', isActive && 'bg-white/[0.06] text-foreground')}>
                      {item.label}
                    </NavLink>
                  ))}
                  <a href="https://skytechbr.vercel.app/" target="_blank" rel="noreferrer noopener" className="flex min-h-11 items-center rounded-lg px-3 text-sm text-muted-foreground hover:text-foreground">
                    Site SKY TECH
                  </a>
                  <Button asChild variant="outline" className="mt-4">
                    <Link to={accountHref} onClick={() => setOpen(false)}>{accountLabel}</Link>
                  </Button>
                </nav>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>
      <main id="conteudo" className="flex-1">
        <Outlet />
      </main>
      <footer className="border-t border-border bg-[#050607]">
        <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
          <div>
            <Logo />
            <p className="mt-3 max-w-sm">Tecnologia que move o futuro. Pagamentos dos serviços SKY TECH processados pelo Mercado Pago.</p>
          </div>
          <nav className="flex flex-wrap gap-4" aria-label="Rodapé">
            <Link className="hover:text-foreground" to="/termos">Termos de uso</Link>
            <Link className="hover:text-foreground" to="/privacidade">Privacidade</Link>
            <Link className="hover:text-foreground" to="/suporte">Suporte</Link>
          </nav>
        </div>
      </footer>
    </div>
  )
}
