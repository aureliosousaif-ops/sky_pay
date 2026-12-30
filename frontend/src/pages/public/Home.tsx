import { ArrowDown, ArrowUpRight, CreditCard, LockKeyhole, QrCode, ShieldCheck } from 'lucide-react'
import { Link } from 'react-router'

import { Logo } from '@/components/common'
import { Button } from '@/components/ui/button'

import { LookupForm } from './Lookup'

const STEPS = [
  { n: '01', icon: ArrowUpRight, title: 'Receba o link', text: 'A SKY TECH envia um link individual da sua cobrança por WhatsApp ou e-mail.' },
  { n: '02', icon: QrCode, title: 'Escolha como pagar', text: 'PIX com QR Code na hora ou cartão de crédito, com parcelamento quando disponível.' },
  { n: '03', icon: ShieldCheck, title: 'Confirmação automática', text: 'O Mercado Pago confirma o pagamento e a cobrança é baixada sem você enviar comprovante.' },
]

export default function Home() {
  return (
    <>
      <section className="relative overflow-hidden">
        <span aria-hidden className="ghost-word absolute right-[-2vw] bottom-[-3vw] text-[22vw] leading-none whitespace-nowrap">
          SKY TECH
        </span>
        <div className="relative mx-auto grid max-w-7xl gap-12 px-5 pt-10 pb-20 md:grid-cols-[1.1fr_1fr] md:pt-16 md:pb-28">
          <div className="sky-card fade-in p-7 sm:p-10">
            <span className="eyebrow">✦ Tecnologia • IA • Automação</span>
            <Logo className="mt-7 -ml-1" size="lg" compact />
            <h1 className="mt-6 text-[2.6rem] leading-[1.02] font-bold tracking-[-0.055em] sm:text-6xl">Pague seus serviços com segurança.</h1>
            <p className="mt-6 max-w-xl text-[17px] text-[#c5cbd0]">
              Sites, sistemas, automações e agentes de IA: cada serviço contratado tem sua cobrança própria, paga por PIX ou cartão e
              confirmada automaticamente.
            </p>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link to="/consultar">
                  Consultar minha cobrança <ArrowUpRight />
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <a href="#como-funciona">
                  Como funciona <ArrowDown />
                </a>
              </Button>
            </div>
            <ul className="mt-10 flex flex-wrap gap-x-6 gap-y-3 text-xs tracking-[0.05em] text-muted-foreground">
              <li className="flex items-center gap-2"><QrCode className="size-4 text-gold" /> PIX instantâneo</li>
              <li className="flex items-center gap-2"><CreditCard className="size-4 text-gold" /> Cartão em até 12x</li>
              <li className="flex items-center gap-2"><ShieldCheck className="size-4 text-gold" /> Mercado Pago</li>
            </ul>
          </div>
          <div className="fade-in fade-in-late self-center">
            <div className="sky-card p-7 shadow-[0_30px_80px_rgba(0,0,0,0.55)] sm:p-9">
              <h2 className="text-2xl font-bold tracking-[-0.04em]">Já tem o número da cobrança?</h2>
              <p className="mt-2 text-sm text-muted-foreground">Informe o número e o CPF/CNPJ ou e-mail do titular.</p>
              <div className="mt-7">
                <LookupForm compact />
              </div>
            </div>
            <p className="mt-4 text-center text-xs text-muted-foreground">
              Ainda não tem conta? <Link className="text-foreground underline-offset-4 hover:underline" to="/cadastro">Crie a sua</Link> e acompanhe tudo.
            </p>
          </div>
        </div>
      </section>

      <section id="como-funciona" className="mx-auto max-w-7xl scroll-mt-24 px-5 py-20 md:py-28">
        <span className="eyebrow">Processo</span>
        <h2 className="mt-5 max-w-2xl text-4xl leading-[1.02] font-bold tracking-[-0.055em] sm:text-6xl">Do link ao pagamento confirmado.</h2>
        <ol className="mt-14 grid gap-5 md:grid-cols-3">
          {STEPS.map((step) => (
            <li key={step.n} className="sky-card p-8 sm:p-9">
              <div className="flex items-center justify-between">
                <span className="grid size-11 place-items-center rounded-xl border border-border bg-white/[0.04]">
                  <step.icon className="size-5" />
                </span>
                <span className="font-heading text-sm text-muted-foreground tabular-nums">{step.n}</span>
              </div>
              <h3 className="mt-8 text-xl font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm text-[#c9c9d2]">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mx-auto max-w-7xl px-5 pb-24">
        <div className="sky-card flex flex-col gap-8 bg-[radial-gradient(ellipse_at_90%_0,rgba(201,201,210,0.12),transparent_45%)] p-8 sm:p-12 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-5">
            <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-gold/40 bg-gold/[0.06]">
              <LockKeyhole className="size-5 text-gold" />
            </span>
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.04em] sm:text-3xl">Seus dados de cartão não passam pela SKY TECH.</h2>
              <p className="mt-3 max-w-2xl text-sm text-[#c9c9d2]">
                O cartão é digitado no formulário seguro do Mercado Pago e transformado em token. A confirmação do pagamento vem
                diretamente do Mercado Pago, nunca de um simples retorno de página.
              </p>
            </div>
          </div>
          <Button asChild variant="outline" size="lg">
            <Link to="/suporte">
              Falar com o suporte <ArrowUpRight />
            </Link>
          </Button>
        </div>
      </section>
    </>
  )
}
