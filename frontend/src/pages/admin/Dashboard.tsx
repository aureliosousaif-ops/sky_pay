import { useQuery } from '@tanstack/react-query'
import { ArrowDownLeft, ArrowUpRight, FilePlus2, UserPlus } from 'lucide-react'
import { Link } from 'react-router'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { useAuth } from '@/auth/AuthProvider'
import { Money } from '@/components/common'
import { ErrorState, LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { formatDateTime, formatMoney, METHOD_LABEL } from '@/lib/format'
import { cn } from '@/lib/utils'

type DashboardData = {
  received_total: string
  net_revenue_estimated: string
  fees_estimated: string
  refunds_total: string
  pending_total: string
  pending_count: number
  approved_count: number
  rejected_count: number
  active_subscriptions: number
  customers_count: number
  monthly: { month: string; received: string; fees: string; refunds: string; net: string }[]
  by_method: { method: string; total: string; count: number }[]
  recent_transactions: { id: number; kind: string; direction: string; amount: string; invoice_number: string | null; description: string; occurred_at: string }[]
}

const tooltipStyle = { background: '#0b0e11', border: '1px solid rgba(241,243,245,.12)', borderRadius: 10, color: '#f1f3f5', fontSize: 12 }

export default function AdminDashboard() {
  const { can } = useAuth()
  const { data, isLoading, error, refetch, dataUpdatedAt } = useQuery({ queryKey: ['admin-dashboard'], queryFn: () => api<DashboardData>('/api/admin/dashboard/'), refetchInterval: 60_000 })
  if (isLoading) return <LoadingRows rows={6} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />

  const monthly = data.monthly.map((m) => ({ ...m, received: Number(m.received), net: Number(m.net) }))
  const methods = data.by_method.map((m) => ({ name: METHOD_LABEL[m.method] ?? m.method, total: Number(m.total), count: m.count }))
  const methodsTotal = methods.reduce((sum, m) => sum + m.total, 0)
  const attempts = data.approved_count + data.rejected_count
  const approvalRate = attempts ? Math.round((data.approved_count / attempts) * 100) : null

  return (
    <div className="space-y-6">
      {/* Recebido: o número que importa, com o histórico logo abaixo */}
      <section className="sky-card surface-grid relative overflow-hidden">
        <div className="flex flex-col gap-6 p-5 sm:p-7 md:flex-row md:items-start md:justify-between">
          <div>
            <h1 className="text-sm font-normal tracking-normal text-muted-foreground" style={{ fontFamily: 'var(--font-sans)' }}>Recebido até agora</h1>
            <p className="money mt-2 text-[2.6rem] leading-none font-semibold tracking-[-0.04em] sm:text-6xl">{formatMoney(data.received_total)}</p>
            <p className="mt-3 text-sm text-muted-foreground">
              Líquido estimado <Money value={data.net_revenue_estimated} className="text-foreground" />
              <span className="mx-2 text-border">|</span>
              Taxas <Money value={data.fees_estimated} />
            </p>
          </div>
          {(can('invoices.manage') || can('customers.manage')) && (
            <div className="flex flex-wrap gap-2">
              {can('invoices.manage') && (
                <Button asChild><Link to="/admin/cobrancas?novo=1"><FilePlus2 /> Nova cobrança</Link></Button>
              )}
              {can('customers.manage') && (
                <Button asChild variant="outline"><Link to="/admin/clientes?novo=1"><UserPlus /> Novo cliente</Link></Button>
              )}
            </div>
          )}
        </div>
        <div className={monthly.length === 0 ? "h-16" : "h-48 sm:h-60"} role="img" aria-label="Gráfico de recebimentos por mês">
          {monthly.length === 0 ? (
            <div className="flex h-full items-end px-5 pb-5 sm:px-7">
              <div className="w-full border-t border-dashed border-border pt-3 font-mono text-[11px] text-muted-foreground">
                Aguardando o primeiro pagamento confirmado
              </div>
            </div>
          ) : (
            <ResponsiveContainer>
              <AreaChart data={monthly} margin={{ left: 0, right: 0, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="recebido" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--gold)" stopOpacity={0.28} />
                    <stop offset="100%" stopColor="var(--gold)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="rgba(241,243,245,.05)" vertical={false} />
                <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} padding={{ left: 24, right: 24 }} />
                <YAxis hide />
                <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} cursor={{ stroke: 'rgba(230,199,123,.4)' }} />
                <Area type="monotone" dataKey="received" name="Recebido" stroke="var(--gold)" fill="url(#recebido)" strokeWidth={2} activeDot={{ r: 4, fill: 'var(--gold)' }} />
                <Area type="monotone" dataKey="net" name="Líquido (estim.)" stroke="rgba(241,243,245,.45)" strokeDasharray="4 4" fill="transparent" strokeWidth={1.5} />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </div>
      </section>

      {/* Leituras: uma faixa só, divisões finas */}
      <section aria-label="Indicadores" className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card/40 lg:grid-cols-4">
        <Readout label="A receber" value={formatMoney(data.pending_total)} detail={`${data.pending_count} cobrança${data.pending_count === 1 ? '' : 's'} em aberto`} to="/admin/cobrancas" />
        <Readout
          label="Aprovação"
          value={approvalRate === null ? '—' : `${approvalRate}%`}
          detail={`${data.approved_count} aprovados, ${data.rejected_count} recusados`}
          to="/admin/pagamentos"
        />
        <Readout label="Assinaturas ativas" value={String(data.active_subscriptions)} detail="Cobradas todo mês" to="/admin/assinaturas" />
        <Readout label="Clientes" value={String(data.customers_count)} detail={`Estornos ${formatMoney(data.refunds_total)}`} to="/admin/clientes" />
      </section>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="sky-card p-5 sm:p-6">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-base font-semibold sm:text-lg">Movimentações recentes</h2>
            <span className="shrink-0 font-mono text-[11px] whitespace-nowrap text-muted-foreground">{new Date(dataUpdatedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
          </div>
          {data.recent_transactions.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">
              Nada por aqui ainda. Quando um cliente pagar, a movimentação aparece nesta lista.
            </p>
          ) : (
            <ul className="mt-4 divide-y divide-border">
              {data.recent_transactions.map((t) => {
                const credit = t.direction === 'credit'
                return (
                  <li key={t.id} className="flex items-center gap-3 py-3">
                    <span className={cn('grid size-8 shrink-0 place-items-center rounded-full border', credit ? 'border-success/30 text-success' : 'border-destructive/30 text-destructive')}>
                      {credit ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm">{t.description}</p>
                      <p className="truncate font-mono text-[11px] text-muted-foreground">
                        {t.invoice_number ?? 'sem cobrança'} / {formatDateTime(t.occurred_at)}
                      </p>
                    </div>
                    <span className={cn('money shrink-0 text-sm font-medium', credit ? 'text-foreground' : 'text-destructive')}>
                      {credit ? '+' : '−'} {formatMoney(t.amount)}
                    </span>
                  </li>
                )
              })}
            </ul>
          )}
        </section>

        <section className="sky-card p-5 sm:p-6">
          <h2 className="text-lg font-semibold">Como pagam</h2>
          {methods.length === 0 ? (
            <p className="mt-6 text-sm text-muted-foreground">A divisão entre PIX e cartão aparece depois dos primeiros pagamentos.</p>
          ) : (
            <ul className="mt-5 space-y-4">
              {methods.map((m) => {
                const pct = methodsTotal ? Math.round((m.total / methodsTotal) * 100) : 0
                return (
                  <li key={m.name}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span>{m.name}</span>
                      <span className="money text-muted-foreground">{formatMoney(m.total)} <span className="ml-1 font-mono text-[11px]">{pct}%</span></span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                      <div className="h-full rounded-full bg-gold" style={{ width: `${Math.max(pct, 2)}%` }} />
                    </div>
                    <p className="mt-1 font-mono text-[11px] text-muted-foreground">{m.count} pagamento{m.count === 1 ? '' : 's'}</p>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function Readout({ label, value, detail, to }: { label: string; value: string; detail: string; to: string }) {
  return (
    <Link
      to={to}
      className="group -mt-px -ml-px border-t border-l border-border p-4 transition-colors hover:bg-card focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-gold sm:p-5"
    >
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="money mt-2 text-xl font-semibold tracking-[-0.03em] sm:text-2xl">{value}</p>
      <p className="mt-1 truncate text-xs text-muted-foreground group-hover:text-foreground/80">{detail}</p>
    </Link>
  )
}
