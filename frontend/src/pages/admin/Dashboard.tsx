import { useQuery } from '@tanstack/react-query'
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

import { Money, PageHeader, StatCard } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { EmptyState, ErrorState, LoadingRows } from '@/components/states'
import { api } from '@/lib/api'
import { formatDateTime, formatMoney, METHOD_LABEL } from '@/lib/format'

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

const tooltipStyle = { background: 'var(--popover)', border: '1px solid var(--border)', borderRadius: 10, color: 'var(--foreground)' }

export default function AdminDashboard() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['admin-dashboard'], queryFn: () => api<DashboardData>('/api/admin/dashboard/') })
  if (isLoading) return <LoadingRows rows={6} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />
  const monthly = data.monthly.map((m) => ({ ...m, received: Number(m.received), net: Number(m.net) }))
  const byMethod = data.by_method.map((m) => ({ name: METHOD_LABEL[m.method] ?? m.method, total: Number(m.total) }))
  return (
    <>
      <PageHeader title="Dashboard financeiro" description="Valores confirmados pelo Mercado Pago. Taxas e receita líquida são estimativas." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Faturamento recebido" value={data.received_total} />
        <StatCard label="Receita líquida estimada" value={data.net_revenue_estimated} hint={`Taxas ${formatMoney(data.fees_estimated)} · Estornos ${formatMoney(data.refunds_total)}`} />
        <StatCard label="Valores pendentes" value={data.pending_total} hint={`${data.pending_count} cobrança(s)`} />
        <StatCard label="Clientes cadastrados" value={data.customers_count} money={false} />
        <StatCard label="Pagamentos aprovados" value={data.approved_count} money={false} />
        <StatCard label="Pagamentos recusados" value={data.rejected_count} money={false} />
        <StatCard label="Assinaturas ativas" value={data.active_subscriptions} money={false} />
        <StatCard label="Estornos" value={data.refunds_total} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[2fr_1fr]">
        <section className="sky-card p-5">
          <h2 className="font-semibold">Recebimentos por mês</h2>
          {monthly.length === 0 ? (
            <div className="mt-4"><EmptyState title="Sem recebimentos ainda" description="O gráfico aparece após o primeiro pagamento confirmado." /></div>
          ) : (
            <div className="mt-4 h-72" role="img" aria-label="Gráfico de recebimentos mensais">
              <ResponsiveContainer>
                <AreaChart data={monthly} margin={{ left: 8, right: 8 }}>
                  <defs>
                    <linearGradient id="g1" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--chart-1)" stopOpacity={0.45} />
                      <stop offset="100%" stopColor="var(--chart-1)" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="month" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} tickFormatter={(v) => `R$${Math.round(v / 1000)}k`} />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} />
                  <Area type="monotone" dataKey="received" name="Recebido" stroke="var(--chart-1)" fill="url(#g1)" strokeWidth={2} />
                  <Area type="monotone" dataKey="net" name="Líquido (estim.)" stroke="var(--chart-2)" fill="transparent" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
        <section className="sky-card p-5">
          <h2 className="font-semibold">Por método</h2>
          {byMethod.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">Sem pagamentos aprovados.</p>
          ) : (
            <div className="mt-4 h-72" role="img" aria-label="Gráfico de pagamentos por método">
              <ResponsiveContainer>
                <BarChart data={byMethod}>
                  <CartesianGrid stroke="var(--border)" vertical={false} />
                  <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={12} tickLine={false} axisLine={false} />
                  <YAxis hide />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => formatMoney(Number(v))} cursor={{ fill: 'var(--muted)' }} />
                  <Bar dataKey="total" name="Total" fill="var(--chart-1)" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </section>
      </div>

      <h2 className="mt-8 mb-3 font-semibold">Histórico de transações</h2>
      <DataTable
        rows={data.recent_transactions}
        empty="Nenhuma transação registrada."
        columns={[
          { key: 'date', header: 'Data', cell: (t) => formatDateTime(t.occurred_at) },
          { key: 'desc', header: 'Descrição', cell: (t) => t.description },
          { key: 'inv', header: 'Cobrança', cell: (t) => <span className="money text-sm">{t.invoice_number ?? '—'}</span> },
          {
            key: 'amount',
            header: 'Valor',
            className: 'text-right',
            cell: (t) => <span className={t.direction === 'credit' ? 'text-success' : 'text-destructive'}>{t.direction === 'credit' ? '+' : '−'} <Money value={t.amount} /></span>,
          },
        ]}
      />
    </>
  )
}
