import { ArrowUpRight, Menu } from 'lucide-react'
import { useState } from 'react'
import { Link, NavLink, Outlet } from 'react-router'

import { useAuth } from '@/auth/AuthProvider'
import { Logo } from '@/components/common'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

const NAV = [
  { to: '/consultar', label: 'Consultar cobrança' },
  { to: '/suporte', label: 'Suporte' },
]

export function PublicLayout() {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const accountHref = user ? (user.is_panel_user ? '/admin' : '/cliente') : '/entrar'

  const links = (
    <>
      {NAV.map((item) => (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={() => setOpen(false)}
          className={({ isActive }) =>
            cn('px-3 py-2 text-xs tracking-[0.05em] text-muted-foreground transition-colors hover:text-foreground', isActive && 'text-foreground')
          }
        >
          {item.label}
        </NavLink>
      ))}
      <a
        href="https://skytechbr.vercel.app/"
        target="_blank"
        rel="noreferrer noopener"
        className="px-3 py-2 text-xs tracking-[0.05em] text-muted-foreground transition-colors hover:text-foreground"
      >
        Site SKY TECH
      </a>
    </>
  )

  return (
    <div className="flex min-h-svh flex-col">
      <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-primary focus:px-3 focus:py-2">
        Pular para o conteúdo
      </a>
      <header className="sticky top-0 z-40 bg-[linear-gradient(rgba(7,9,11,0.94),rgba(7,9,11,0.68)_72%,transparent)] backdrop-blur-sm">
        <div className="mx-auto flex h-20 max-w-7xl items-center justify-between px-5">
          <Link to="/" aria-label="SKY TECH PAY — início">
            <Logo />
          </Link>
          <nav className="hidden items-center gap-1 md:flex" aria-label="Principal">
            {links}
            <Link
              to="/consultar"
              className="ml-3 inline-flex h-9 items-center gap-1 rounded-full border border-gold/45 bg-gold/[0.06] px-4 text-xs tracking-[0.05em] transition-colors hover:border-gold hover:bg-gold/10"
            >
              Pagar cobrança <ArrowUpRight className="size-3.5" />
            </Link>
            <Link
              to={accountHref}
              className="ml-2 inline-flex h-9 items-center gap-1 rounded-full border border-foreground/40 bg-white/[0.024] px-4 text-xs tracking-[0.05em] transition-colors hover:border-foreground hover:bg-white/[0.06]"
            >
              {user ? 'Minha área' : 'Entrar'} <ArrowUpRight className="size-3.5" />
            </Link>
          </nav>
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="md:hidden" aria-label="Abrir menu">
                <Menu />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="w-72 p-6">
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <nav className="mt-8 flex flex-col gap-1" aria-label="Menu móvel">
                {links}
                <Button asChild className="mt-4">
                  <Link to={accountHref} onClick={() => setOpen(false)}>
                    {user ? 'Minha área' : 'Entrar'}
                  </Link>
                </Button>
              </nav>
            </SheetContent>
          </Sheet>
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
