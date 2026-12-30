import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, ExternalLink, Loader2, Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { z } from 'zod'

import { Field, Money, PageHeader, Pagination, StatCard, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { EmptyState, ErrorState, LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, download, qs, type Paginated } from '@/lib/api'
import { formatDate, METHOD_LABEL } from '@/lib/format'
import { mountCardBrick } from '@/lib/mercadopago'
import { usePublicConfig } from '@/lib/queries'
import type { CancellationRequest, Contract, Invoice, Payment, Service, Subscription } from '@/lib/types'

type Dashboard = {
  customer: { name: string; email: string }
  pending_count: number
  pending_total: string
  paid_total: string
  active_subscriptions: number
  active_contracts: number
  upcoming: Invoice[]
}

export function CustomerDashboard() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['me-dashboard'], queryFn: () => api<Dashboard>('/api/me/dashboard/') })
  if (isLoading) return <LoadingRows rows={4} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />
  return (
    <>
      <PageHeader title={`Olá, ${data.customer.name.split(' ')[0]}`} description="Resumo da sua conta SKY TECH." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Em aberto" value={data.pending_total} hint={`${data.pending_count} cobrança(s)`} />
        <StatCard label="Total pago" value={data.paid_total} />
        <StatCard label="Assinaturas ativas" value={data.active_subscriptions} money={false} />
        <StatCard label="Serviços contratados" value={data.active_contracts} money={false} />
      </div>
      <h2 className="mt-10 mb-4 text-lg font-semibold">Próximos vencimentos</h2>
      {data.upcoming.length === 0 ? (
        <EmptyState title="Nenhuma cobrança a vencer" description="Quando houver uma nova cobrança, ela aparecerá aqui." />
      ) : (
        <InvoiceList invoices={data.upcoming} />
      )}
    </>
  )
}

function InvoiceList({ invoices }: { invoices: Invoice[] }) {
  return (
    <DataTable
      rows={invoices}
      columns={[
        { key: 'number', header: 'Cobrança', cell: (i) => <span className="money text-sm">{i.number}</span> },
        { key: 'desc', header: 'Descrição', cell: (i) => <span className="line-clamp-1">{i.description}</span> },
        { key: 'due', header: 'Vencimento', cell: (i) => formatDate(i.due_date) },
        { key: 'total', header: 'Total', cell: (i) => <Money value={i.total} /> },
        { key: 'status', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
        { key: 'action', header: '', className: 'text-right', cell: (i) => <PayButton invoice={i} /> },
      ]}
    />
  )
}

function PayButton({ invoice }: { invoice: Invoice }) {
  const [loading, setLoading] = useState(false)
  if (!['pending', 'overdue'].includes(invoice.status) || (!invoice.allow_pix && !invoice.allow_card)) return null
  return (
    <Button
      size="sm"
      disabled={loading}
      onClick={async (e) => {
        e.stopPropagation()
        setLoading(true)
        try {
          const detail = await api<Invoice>(`/api/me/invoices/${invoice.id}/`)
          if (detail.public_token) window.location.assign(`/pagar/${detail.public_token}`)
        } catch (err) {
          toastError(err)
        } finally {
          setLoading(false)
        }
      }}
    >
      {loading ? <Loader2 className="animate-spin" /> : null} Pagar
    </Button>
  )
}

export function CustomerInvoices() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['me-invoices', page, status],
    queryFn: () => api<Paginated<Invoice>>(`/api/me/invoices/${qs({ page, status, ordering: '-due_date' })}`),
  })
  return (
    <>
      <PageHeader title="Cobranças" description="Todas as cobranças emitidas para você." />
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'pending', 'overdue', 'paid', 'cancelled', 'refunded']} />
      {isLoading || error ? (
        <DataTable rows={[]} columns={[]} loading={isLoading} error={error} onRetry={() => refetch()} />
      ) : data?.results.length ? (
        <InvoiceList invoices={data.results} />
      ) : (
        <EmptyState title="Nenhuma cobrança" />
      )}
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </>
  )
}

export function StatusFilter({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: string[] }) {
  const labels: Record<string, string> = {
    '': 'Todas', pending: 'Pendentes', overdue: 'Vencidas', paid: 'Pagas', cancelled: 'Canceladas', refunded: 'Estornadas',
    approved: 'Aprovados', rejected: 'Recusados', active: 'Ativas', in_process: 'Em análise', partially_refunded: 'Estorno parcial',
    open: 'Em aberto', inactive: 'Inativos', paused: 'Pausadas', failed: 'Falhas', processed: 'Processados', invalid_signature: 'Assinatura inválida',
  }
  return (
    <div className="mb-4 flex flex-wrap gap-2" role="group" aria-label="Filtrar por status">
      {options.map((opt) => (
        <Button key={opt || 'all'} size="sm" variant={value === opt ? 'default' : 'outline'} aria-pressed={value === opt} onClick={() => onChange(opt)}>
          {labels[opt] ?? opt}
        </Button>
      ))}
    </div>
  )
}

export function CustomerPayments() {
  const [page, setPage] = useState(1)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['me-payments', page],
    queryFn: () => api<Paginated<Payment>>(`/api/me/payments/${qs({ page })}`),
  })
  return (
    <>
      <PageHeader title="Pagamentos e comprovantes" description="Histórico de pagamentos realizados." />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhum pagamento registrado."
        columns={[
          { key: 'date', header: 'Data', cell: (p) => formatDate(p.approved_at ?? p.created_at) },
          { key: 'inv', header: 'Cobrança', cell: (p) => <span className="money text-sm">{p.invoice_number}</span> },
          { key: 'method', header: 'Meio', cell: (p) => `${METHOD_LABEL[p.method] ?? p.method}${p.installments > 1 ? ` · ${p.installments}x` : ''}` },
          { key: 'amount', header: 'Valor', cell: (p) => <Money value={p.amount} /> },
          { key: 'status', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
          {
            key: 'receipt',
            header: '',
            className: 'text-right',
            cell: (p) =>
              ['approved', 'partially_refunded', 'refunded'].includes(p.status) ? (
                <Button size="sm" variant="outline" onClick={() => download(`/api/me/payments/${p.id}/receipt/`, `comprovante-${p.invoice_number}.pdf`).catch(toastError)}>
                  <Download /> Comprovante
                </Button>
              ) : null,
          },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </>
  )
}

export function CustomerServices() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['me-contracts'], queryFn: () => api<Paginated<Contract>>('/api/me/contracts/') })
  return (
    <>
      <PageHeader title="Serviços contratados" actions={<CancellationDialog kind="contract" options={data?.results.filter((c) => c.status === 'active') ?? []} />} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhum serviço contratado."
        columns={[
          { key: 'service', header: 'Serviço', cell: (c) => c.service_name },
          { key: 'start', header: 'Início', cell: (c) => formatDate(c.start_date) },
          { key: 'price', header: 'Valor', cell: (c) => <Money value={c.price} /> },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
        ]}
      />
    </>
  )
}

export function CustomerSubscriptions() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['me-subscriptions'], queryFn: () => api<Paginated<Subscription>>('/api/me/subscriptions/') })
  const [selected, setSelected] = useState<number | null>(null)
  const active = data?.results.filter((s) => ['active', 'pending', 'paused'].includes(s.status)) ?? []
  return (
    <>
      <PageHeader
        title="Assinaturas"
        description="Cartão: renovação automática pelo Mercado Pago. PIX: uma nova cobrança a cada ciclo."
        actions={
          <>
            <SubscribeDialog />
            <CancellationDialog kind="subscription" options={active} />
          </>
        }
      />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Você não possui assinaturas."
        onRowClick={(s) => setSelected(s.id)}
        columns={[
          { key: 'service', header: 'Plano', cell: (s) => s.service_name },
          { key: 'method', header: 'Pagamento', cell: (s) => METHOD_LABEL[s.method] },
          { key: 'amount', header: 'Valor', cell: (s) => <Money value={s.amount} /> },
          { key: 'next', header: 'Próxima cobrança', cell: (s) => formatDate(s.next_billing_date) },
          { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
        ]}
      />
      {selected && <SubscriptionDetailDialog id={selected} onClose={() => setSelected(null)} />}
    </>
  )
}

function SubscriptionDetailDialog({ id, onClose }: { id: number; onClose: () => void }) {
  const { data, isLoading } = useQuery({ queryKey: ['me-subscription', id], queryFn: () => api<Subscription>(`/api/me/subscriptions/${id}/`) })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{data?.service_name ?? 'Assinatura'}</DialogTitle>
          <DialogDescription>Histórico de renovações e tentativas de cobrança.</DialogDescription>
        </DialogHeader>
        {isLoading || !data ? (
          <LoadingRows rows={3} />
        ) : (
          <div className="max-h-[60vh] space-y-3 overflow-y-auto">
            {data.gateway_init_point && data.status === 'pending' && (
              <Button asChild>
                <a href={data.gateway_init_point} target="_blank" rel="noreferrer noopener">
                  Autorizar no Mercado Pago <ExternalLink />
                </a>
              </Button>
            )}
            {!data.cycles?.length && <p className="text-sm text-muted-foreground">Nenhum ciclo registrado ainda.</p>}
            {data.cycles?.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3 text-sm">
                <div>
                  <p className="font-medium">Ciclo {c.cycle_number}</p>
                  <p className="text-muted-foreground">
                    {formatDate(c.period_start)} – {formatDate(c.period_end)} {c.attempts > 0 && `· ${c.attempts} tentativa(s)`}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <Money value={c.amount} />
                  <StatusBadge status={c.status} />
                  {c.invoice_token && (
                    <Button size="sm" asChild>
                      <Link to={`/pagar/${c.invoice_token}`}>Pagar</Link>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function SubscribeDialog() {
  const queryClient = useQueryClient()
  const { data: config } = usePublicConfig()
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<Service | null>(null)
  const [method, setMethod] = useState<'pix' | 'credit_card'>('pix')
  const [busy, setBusy] = useState(false)
  const { data: plans } = useQuery({ queryKey: ['me-catalog'], queryFn: () => api<Service[]>('/api/me/catalog/'), enabled: open })

  const create = async (cardToken?: string) => {
    if (!plan) return
    setBusy(true)
    try {
      await api('/api/me/subscriptions/', { method: 'POST', body: { service: plan.id, method, card_token: cardToken } })
      toast.success(method === 'pix' ? 'Assinatura criada. A primeira cobrança PIX já está disponível.' : 'Assinatura no cartão autorizada.')
      queryClient.invalidateQueries({ queryKey: ['me-subscriptions'] })
      setOpen(false)
    } catch (e) {
      toastError(e)
      throw e
    } finally {
      setBusy(false)
    }
  }

  useEffect(() => {
    if (!open || method !== 'credit_card' || !plan || !config?.mp_public_key) return
    let controller: { unmount: () => void } | null = null
    let cancelled = false
    mountCardBrick({
      publicKey: config.mp_public_key,
      containerId: 'subscription-card-brick',
      amount: Number(plan.price),
      maxInstallments: 1,
      onSubmit: async (data) => create(data.token),
    })
      .then((c) => (cancelled ? c.unmount() : (controller = c)))
      .catch(() => toast.error('Não foi possível carregar o formulário do cartão.'))
    return () => {
      cancelled = true
      controller?.unmount()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, method, plan?.id, config?.mp_public_key])

  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) setPlan(null) }}>
      <DialogTrigger asChild>
        <Button><Plus /> Nova assinatura</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Contratar plano</DialogTitle>
          <DialogDescription>Escolha o plano e a forma de pagamento recorrente.</DialogDescription>
        </DialogHeader>
        <div className="max-h-[65vh] space-y-4 overflow-y-auto">
          {!plans ? (
            <LoadingRows rows={2} />
          ) : plans.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum plano disponível no momento.</p>
          ) : (
            <div className="grid gap-2" role="radiogroup" aria-label="Planos">
              {plans.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="radio"
                  aria-checked={plan?.id === p.id}
                  onClick={() => setPlan(p)}
                  className={`rounded-lg border p-3 text-left transition-colors ${plan?.id === p.id ? 'border-primary bg-primary/10' : 'border-border hover:bg-muted'}`}
                >
                  <span className="flex justify-between gap-2 font-medium">
                    {p.name} <Money value={p.price} />
                  </span>
                  <span className="text-xs text-muted-foreground">
                    a cada {p.frequency} {p.frequency_type === 'months' ? 'mês(es)' : 'dia(s)'}
                  </span>
                </button>
              ))}
            </div>
          )}
          {plan && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <Button variant={method === 'pix' ? 'default' : 'outline'} onClick={() => setMethod('pix')}>PIX por ciclo</Button>
                <Button variant={method === 'credit_card' ? 'default' : 'outline'} onClick={() => setMethod('credit_card')} disabled={!config?.mp_public_key}>
                  Cartão automático
                </Button>
              </div>
              {method === 'pix' ? (
                <Button className="w-full" disabled={busy} onClick={() => create().catch(() => undefined)}>
                  {busy && <Loader2 className="animate-spin" />} Confirmar assinatura PIX
                </Button>
              ) : (
                <div id="subscription-card-brick" />
              )}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CancellationDialog({ kind, options }: { kind: 'subscription' | 'contract'; options: (Subscription | Contract)[] }) {
  const queryClient = useQueryClient()
  const [open, setOpen] = useState(false)
  const [target, setTarget] = useState<number | ''>('')
  const [reason, setReason] = useState('')
  const mutation = useMutation({
    mutationFn: () => api('/api/me/cancellation-requests/', { method: 'POST', body: { [kind]: target, reason } }),
    onSuccess: () => {
      toast.success('Solicitação enviada. A equipe SKY TECH vai analisar.')
      queryClient.invalidateQueries({ queryKey: ['me-cancellations'] })
      setOpen(false)
      setReason('')
      setTarget('')
    },
    onError: toastError,
  })
  if (!options.length) return null
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">Solicitar cancelamento</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Solicitar cancelamento</DialogTitle>
          <DialogDescription>Sua solicitação será analisada conforme as condições comerciais do serviço.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label={kind === 'subscription' ? 'Assinatura' : 'Serviço'} htmlFor="cancel-target">
            <select
              id="cancel-target"
              className="h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm"
              value={target}
              onChange={(e) => setTarget(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">Selecione…</option>
              {options.map((o) => (
                <option key={o.id} value={o.id}>{o.service_name}</option>
              ))}
            </select>
          </Field>
          <Field label="Motivo" htmlFor="cancel-reason">
            <Textarea id="cancel-reason" rows={4} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <Button className="w-full" disabled={!target || reason.trim().length < 5 || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Enviando…' : 'Enviar solicitação'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function CustomerCancellations() {
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['me-cancellations'],
    queryFn: () => api<Paginated<CancellationRequest>>('/api/me/cancellation-requests/'),
  })
  return (
    <>
      <PageHeader title="Solicitações de cancelamento" />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma solicitação."
        columns={[
          { key: 'date', header: 'Data', cell: (c) => formatDate(c.created_at) },
          { key: 'item', header: 'Item', cell: (c) => c.subscription_service ?? `Serviço #${c.contract}` },
          { key: 'reason', header: 'Motivo', cell: (c) => <span className="line-clamp-2">{c.reason}</span> },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
          { key: 'resp', header: 'Resposta', cell: (c) => c.response || '—' },
        ]}
      />
    </>
  )
}

const profileSchema = z.object({
  name: z.string().trim().min(3, 'Informe seu nome'),
  document: z.string().trim().max(18).optional(),
  phone: z.string().trim().max(30).optional(),
  zip_code: z.string().trim().max(9).optional(),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(2).optional(),
})
type Profile = z.infer<typeof profileSchema> & { email: string }

export function CustomerProfile() {
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['me-profile'], queryFn: () => api<Profile>('/api/me/profile/') })
  const form = useForm<z.infer<typeof profileSchema>>({ resolver: zodResolver(profileSchema), values: data })
  const pwd = useForm<{ current_password: string; new_password: string }>()
  if (isLoading) return <LoadingRows rows={4} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />
  const e = form.formState.errors
  return (
    <>
      <PageHeader title="Dados pessoais" description={data.email} />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <form
          className="space-y-4 sky-card p-6"
          noValidate
          onSubmit={form.handleSubmit(async (v) => {
            try {
              await api('/api/me/profile/', { method: 'PATCH', body: v })
              toast.success('Dados atualizados')
            } catch (err) {
              toastError(err)
            }
          })}
        >
          <Field label="Nome" error={e.name?.message} htmlFor="p-name"><Input id="p-name" {...form.register('name')} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="CPF/CNPJ" htmlFor="p-doc"><Input id="p-doc" {...form.register('document')} /></Field>
            <Field label="Telefone" htmlFor="p-phone"><Input id="p-phone" {...form.register('phone')} /></Field>
            <Field label="CEP" htmlFor="p-zip"><Input id="p-zip" {...form.register('zip_code')} /></Field>
            <Field label="Cidade" htmlFor="p-city"><Input id="p-city" {...form.register('city')} /></Field>
          </div>
          <div className="grid gap-4 sm:grid-cols-[1fr_90px]">
            <Field label="Endereço" htmlFor="p-addr"><Input id="p-addr" {...form.register('address')} /></Field>
            <Field label="UF" error={e.state?.message} htmlFor="p-uf"><Input id="p-uf" maxLength={2} {...form.register('state')} /></Field>
          </div>
          <Button type="submit" disabled={form.formState.isSubmitting}>Salvar dados</Button>
        </form>
        <form
          className="space-y-4 self-start sky-card p-6"
          onSubmit={pwd.handleSubmit(async (v) => {
            try {
              await api('/api/auth/change-password/', { method: 'POST', body: v })
              toast.success('Senha alterada')
              pwd.reset()
            } catch (err) {
              toastError(err)
            }
          })}
        >
          <h2 className="font-semibold">Alterar senha</h2>
          <Field label="Senha atual" htmlFor="pw-cur"><Input id="pw-cur" type="password" autoComplete="current-password" {...pwd.register('current_password', { required: true })} /></Field>
          <Field label="Nova senha" htmlFor="pw-new"><Input id="pw-new" type="password" autoComplete="new-password" {...pwd.register('new_password', { required: true, minLength: 8 })} /></Field>
          <Button type="submit" variant="outline" disabled={pwd.formState.isSubmitting}>Alterar senha</Button>
        </form>
      </div>
    </>
  )
}
