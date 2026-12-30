import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, ExternalLink, Plus, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { useAuth } from '@/auth/AuthProvider'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CopyButton, Field, Money, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDate, formatMoney, METHOD_LABEL, todayISO } from '@/lib/format'
import type { Customer, Invoice, Service, Subscription } from '@/lib/types'
import { StatusFilter } from '@/pages/customer/CustomerPages'

import { InvoiceDetail } from './Invoices'

export default function Subscriptions() {
  const { can } = useAuth()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [creating, setCreating] = useState(false)
  const [viewing, setViewing] = useState<number | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-subscriptions', page, status],
    queryFn: () => api<Paginated<Subscription>>(`/api/admin/subscriptions/${qs({ page, status })}`),
  })
  return (
    <>
      <PageHeader
        title="Assinaturas"
        description="Cartão: recorrência automática (API de Assinaturas Mercado Pago). PIX: nova fatura com QR Code a cada ciclo."
        actions={can('subscriptions.manage') && <Button onClick={() => setCreating(true)}><Plus /> Nova assinatura</Button>}
      />
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'active', 'pending', 'paused', 'cancelled']} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        onRowClick={(s) => setViewing(s.id)}
        columns={[
          { key: 'c', header: 'Cliente', cell: (s) => s.customer_name },
          { key: 'p', header: 'Plano', cell: (s) => s.service_name },
          { key: 'm', header: 'Método', cell: (s) => METHOD_LABEL[s.method] },
          { key: 'a', header: 'Valor', cell: (s) => <Money value={s.amount} /> },
          { key: 'n', header: 'Próxima cobrança', cell: (s) => formatDate(s.next_billing_date) },
          { key: 's', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {creating && <SubscriptionForm onClose={() => setCreating(false)} />}
      {viewing && <SubscriptionDetail id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function SubscriptionForm({ onClose }: { onClose: () => void }) {
  const queryClient = useQueryClient()
  const [search, setSearch] = useState('')
  const [customer, setCustomer] = useState('')
  const [service, setService] = useState('')
  const [method, setMethod] = useState<'pix' | 'credit_card'>('pix')
  const [startDate, setStartDate] = useState(todayISO())
  const customers = useQuery({ queryKey: ['admin-customers-pick', search], queryFn: () => api<Paginated<Customer>>(`/api/admin/customers/${qs({ search, is_active: true })}`) })
  const plans = useQuery({ queryKey: ['admin-plans'], queryFn: () => api<Paginated<Service>>('/api/admin/services/?status=active&page_size=200') })
  const recurring = plans.data?.results.filter((p) => p.billing_type !== 'one_time') ?? []
  const mutation = useMutation({
    mutationFn: () => api<Subscription>('/api/admin/subscriptions/', { method: 'POST', body: { customer: Number(customer), service: Number(service), method, start_date: startDate } }),
    onSuccess: () => {
      toast.success(method === 'pix' ? 'Assinatura criada; primeira fatura PIX emitida.' : 'Assinatura criada. Envie o link de autorização ao cliente.')
      queryClient.invalidateQueries({ queryKey: ['admin-subscriptions'] })
      onClose()
    },
    onError: toastError,
  })
  const select = 'h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nova assinatura</DialogTitle>
          <DialogDescription>No cartão, o cliente autoriza o débito recorrente no link do Mercado Pago.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Buscar cliente" htmlFor="sb-s"><Input id="sb-s" value={search} onChange={(e) => setSearch(e.target.value)} /></Field>
          <Field label="Cliente" htmlFor="sb-c">
            <select id="sb-c" className={select} value={customer} onChange={(e) => setCustomer(e.target.value)}>
              <option value="">Selecione…</option>
              {customers.data?.results.map((c) => <option key={c.id} value={c.id}>{c.name} · {c.email}</option>)}
            </select>
          </Field>
          <Field label="Plano" htmlFor="sb-p" hint={recurring.length === 0 ? 'Cadastre um serviço do tipo mensalidade ou assinatura.' : undefined}>
            <select id="sb-p" className={select} value={service} onChange={(e) => setService(e.target.value)}>
              <option value="">Selecione…</option>
              {recurring.map((p) => <option key={p.id} value={p.id}>{p.name} · {formatMoney(p.price)}</option>)}
            </select>
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Método" htmlFor="sb-m">
              <select id="sb-m" className={select} value={method} onChange={(e) => setMethod(e.target.value as 'pix' | 'credit_card')}>
                <option value="pix">PIX (fatura por ciclo)</option>
                <option value="credit_card">Cartão (recorrência automática)</option>
              </select>
            </Field>
            <Field label="Início" htmlFor="sb-d"><Input id="sb-d" type="date" min={todayISO()} value={startDate} onChange={(e) => setStartDate(e.target.value)} /></Field>
          </div>
          <Button className="w-full" disabled={!customer || !service || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Criando…' : 'Criar assinatura'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function SubscriptionDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: ['admin-subscription', id], queryFn: () => api<Subscription>(`/api/admin/subscriptions/${id}/`) })
  const [invoice, setInvoice] = useState<number | null>(null)
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-subscription', id] })
    queryClient.invalidateQueries({ queryKey: ['admin-subscriptions'] })
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{data ? `${data.service_name} · ${data.customer_name}` : 'Assinatura'}</DialogTitle>
          <DialogDescription>{data && `${METHOD_LABEL[data.method]} · ${formatMoney(data.amount)} a cada ${data.frequency} ${data.frequency_type === 'months' ? 'mês(es)' : 'dia(s)'}`}</DialogDescription>
        </DialogHeader>
        {!data ? <LoadingRows rows={3} /> : (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={data.status} />
              {data.gateway_init_point && data.status === 'pending' && (
                <>
                  <CopyButton value={data.gateway_init_point} label="Copiar link de autorização" />
                  <Button asChild variant="outline"><a href={data.gateway_init_point} target="_blank" rel="noreferrer noopener">Abrir <ExternalLink /></a></Button>
                </>
              )}
              {data.gateway_preapproval_id && (
                <Button variant="outline" onClick={() => api(`/api/admin/subscriptions/${id}/sync/`, { method: 'POST' }).then(() => { toast.success('Sincronizado'); invalidate() }).catch(toastError)}>
                  <RefreshCw /> Sincronizar
                </Button>
              )}
              {can('subscriptions.manage') && data.status !== 'cancelled' && (
                <ConfirmDialog
                  title="Cancelar assinatura?"
                  description={data.method === 'credit_card' ? 'A recorrência será cancelada no Mercado Pago.' : 'Faturas PIX em aberto serão canceladas.'}
                  destructive
                  confirmLabel="Cancelar assinatura"
                  trigger={<Button variant="destructive"><Ban /> Cancelar</Button>}
                  onConfirm={() => api(`/api/admin/subscriptions/${id}/cancel/`, { method: 'POST', body: { reason: 'Cancelada pelo painel' } }).then(() => { toast.success('Assinatura cancelada'); invalidate() }).catch(toastError)}
                />
              )}
            </div>
            <section>
              <h3 className="mb-2 font-semibold">Renovações e tentativas</h3>
              {!data.cycles?.length ? <p className="text-muted-foreground">Nenhum ciclo ainda.</p> : data.cycles.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <span>Ciclo {c.cycle_number} · {formatDate(c.period_start)}–{formatDate(c.period_end)}</span>
                  <span className="text-xs text-muted-foreground">{c.attempts} tentativa(s)</span>
                  <Money value={c.amount} />
                  <StatusBadge status={c.status} />
                  {c.invoice && <Button size="sm" variant="ghost" onClick={() => setInvoice(c.invoice)}>{c.invoice_number}</Button>}
                </div>
              ))}
            </section>
          </div>
        )}
        {invoice && <InvoiceDetail id={invoice} onClose={() => setInvoice(null)} />}
      </DialogContent>
    </Dialog>
  )
}

/** Faturas: cobranças geradas pelos ciclos das assinaturas. */
export function SubscriptionInvoices() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-sub-invoices', page, status],
    queryFn: () => api<Paginated<Invoice>>(`/api/admin/invoices/${qs({ page, status, has_subscription: true })}`),
  })
  return (
    <>
      <PageHeader title="Faturas" description="Faturas de assinaturas: PIX por ciclo e renovações automáticas no cartão." />
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'pending', 'overdue', 'paid', 'cancelled']} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma fatura de assinatura."
        onRowClick={(i) => setViewing(i.id)}
        columns={[
          { key: 'n', header: 'Número', cell: (i) => <span className="money text-sm">{i.number}</span> },
          { key: 'c', header: 'Cliente', cell: (i) => i.customer_name },
          { key: 'd', header: 'Descrição', cell: (i) => <span className="line-clamp-1">{i.description}</span> },
          { key: 'due', header: 'Vencimento', cell: (i) => formatDate(i.due_date) },
          { key: 't', header: 'Total', cell: (i) => <Money value={i.total} /> },
          { key: 's', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {viewing && <InvoiceDetail id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}
