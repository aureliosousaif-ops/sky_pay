import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, MessageCircle, Plus, Send } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { useAuth } from '@/auth/AuthProvider'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { CopyButton, Field, Money, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { FormDialog, MoreFields } from '@/components/FormDialog'
import { LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDate, formatDateTime, formatMoney, METHOD_LABEL, todayISO } from '@/lib/format'
import type { Customer, Invoice, Service } from '@/lib/types'
import { StatusFilter } from '@/pages/customer/CustomerPages'

import { SearchBox } from './Customers'

// Aceita "1.500,00", "1500,00" e "1500.00"; envia sempre "1500.00".
export function normalizeMoney(raw: string) {
  const v = raw.trim().replace(/\s|R\$/g, '')
  return v.includes(',') ? v.replace(/\./g, '').replace(',', '.') : v
}
const money = z.preprocess(
  (v) => (typeof v === 'string' ? normalizeMoney(v) : v),
  z.string().regex(/^\d+(\.\d{1,2})?$/, 'Digite o valor, por exemplo 150,00'),
)
const schema = z
  .object({
    customer: z.coerce.number({ error: 'Selecione o cliente' }).int().positive('Selecione o cliente'),
    service: z.string().optional(),
    description: z.string().trim().min(3, 'Obrigatório').max(255),
    amount: money,
    discount: money,
    due_date: z.string().min(10, 'Obrigatório'),
    payment_conditions: z.string().optional(),
    max_installments: z.coerce.number().int().min(1).max(12),
    allow_pix: z.boolean(),
    allow_card: z.boolean(),
    notes: z.string().optional(),
    send_notification: z.boolean(),
  })
  .refine((d) => Number(d.discount) < Number(d.amount), { path: ['discount'], message: 'Desconto deve ser menor que o valor' })
  .refine((d) => d.allow_pix || d.allow_card, { path: ['allow_card'], message: 'Habilite ao menos um meio' })
  .refine((d) => d.due_date >= todayISO(), { path: ['due_date'], message: 'Vencimento no passado' })
type Form = z.input<typeof schema>

export default function Invoices() {
  const { can } = useAuth()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(() => new URLSearchParams(window.location.search).has('novo'))
  const [viewing, setViewing] = useState<number | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-invoices', page, status, search],
    queryFn: () => api<Paginated<Invoice>>(`/api/admin/invoices/${qs({ page, status, search })}`),
  })
  return (
    <>
      <PageHeader title="Cobranças" description="Gere cobranças com link individual e seguro." actions={can('invoices.manage') && <Button onClick={() => setCreating(true)}><Plus /> Nova cobrança</Button>} />
      <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Número, descrição ou cliente…" />
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'pending', 'overdue', 'paid', 'partially_refunded', 'refunded', 'cancelled']} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        onRowClick={(i) => setViewing(i.id)}
        columns={[
          { key: 'n', header: 'Número', cell: (i) => <span className="money text-sm">{i.number}</span> },
          { key: 'c', header: 'Cliente', cell: (i) => i.customer_name },
          { key: 'd', header: 'Descrição', cell: (i) => <span className="line-clamp-1 max-w-xs">{i.description}</span> },
          { key: 'due', header: 'Vencimento', cell: (i) => formatDate(i.due_date) },
          { key: 't', header: 'Total', cell: (i) => <Money value={i.total} /> },
          { key: 's', header: 'Status', cell: (i) => <StatusBadge status={i.status} /> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {creating && <InvoiceForm onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); setViewing(id) }} />}
      {viewing && <InvoiceDetail id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function InvoiceForm({ onClose, onCreated }: { onClose: () => void; onCreated: (id: number) => void }) {
  const queryClient = useQueryClient()
  const [customerSearch, setCustomerSearch] = useState('')
  const customers = useQuery({
    queryKey: ['admin-customers-pick', customerSearch],
    queryFn: () => api<Paginated<Customer>>(`/api/admin/customers/${qs({ search: customerSearch, is_active: true, page_size: 50 })}`),
  })
  const services = useQuery({ queryKey: ['admin-services-pick'], queryFn: () => api<Paginated<Service>>('/api/admin/services/?status=active&page_size=200') })
  const { register, handleSubmit, formState, setValue, watch } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: {
      amount: '', discount: '0,00', due_date: todayISO(7), max_installments: 1, allow_pix: true, allow_card: true, send_notification: true, service: '',
    },
  })
  const mutation = useMutation({
    mutationFn: (v: Form) => {
      const parsed = schema.parse(v)
      return api<Invoice>('/api/admin/invoices/', { method: 'POST', body: { ...parsed, service: parsed.service ? Number(parsed.service) : null } })
    },
    onSuccess: (inv) => {
      toast.success(`Cobrança ${inv.number} criada`)
      queryClient.invalidateQueries({ queryKey: ['admin-invoices'] })
      onCreated(inv.id)
    },
    onError: toastError,
  })
  const e = formState.errors
  const select = 'h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold'
  const total = Math.max(toNumber(watch('amount')) - toNumber(watch('discount')), 0)
  return (
    <FormDialog
      title="Nova cobrança"
      description="Gera um link de pagamento por PIX ou cartão."
      onClose={onClose}
      onSubmit={handleSubmit((v) => mutation.mutate(v))}
      footer={
        <>
          <p className="mr-auto text-sm text-muted-foreground">
            Cliente paga <Money value={total} className="ml-1 text-base font-semibold text-foreground" />
          </p>
          <Button type="button" variant="ghost" onClick={onClose}>Cancelar</Button>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Gerando…' : 'Gerar cobrança'}</Button>
        </>
      }
    >
      <Field label="Cliente" error={e.customer?.message} htmlFor="iv-cust">
        <div className="space-y-2">
          <Input aria-label="Buscar cliente" placeholder="Buscar por nome ou e-mail" value={customerSearch} onChange={(ev) => setCustomerSearch(ev.target.value)} />
          <select id="iv-cust" className={select} {...register('customer')}>
            <option value="">{customers.data?.results.length === 0 ? 'Nenhum cliente encontrado' : 'Escolha o cliente'}</option>
            {customers.data?.results.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.email})</option>)}
          </select>
        </div>
      </Field>
      <Field label="Descrição" error={e.description?.message} hint="Aparece para o cliente na página de pagamento." htmlFor="iv-desc">
        <Input id="iv-desc" placeholder="Ex.: Site institucional, parcela 1" {...register('description')} />
      </Field>
      <div className="grid gap-5 sm:grid-cols-[1fr_11rem]">
        <Field label="Valor" error={e.amount?.message} htmlFor="iv-amt">
          <div className="relative">
            <span className="money pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-lg text-muted-foreground">R$</span>
            <Input id="iv-amt" inputMode="decimal" placeholder="0,00" className="money h-14 pl-12 text-2xl font-semibold" {...register('amount')} />
          </div>
        </Field>
        <Field label="Vencimento" error={e.due_date?.message} htmlFor="iv-due">
          <Input id="iv-due" type="date" min={todayISO()} className="h-14" {...register('due_date')} />
        </Field>
      </div>
      <MoreFields label="Mais opções: serviço, desconto, parcelas">
        <Field label="Serviço" hint="Preenche valor e parcelas do serviço." htmlFor="iv-svc">
          <select
            id="iv-svc"
            className={select}
            {...register('service', {
              onChange: (ev) => {
                const sv = services.data?.results.find((x) => String(x.id) === ev.target.value)
                if (sv) {
                  setValue('amount', sv.price.replace('.', ','))
                  setValue('max_installments', sv.max_installments)
                  if (!watch('description')) setValue('description', sv.name)
                }
              },
            })}
          >
            <option value="">Cobrança avulsa</option>
            {services.data?.results.map((sv) => <option key={sv.id} value={sv.id}>{sv.name} ({formatMoney(sv.price)})</option>)}
          </select>
        </Field>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Desconto" error={e.discount?.message} htmlFor="iv-disc"><Input id="iv-disc" inputMode="decimal" className="money" {...register('discount')} /></Field>
          <Field label="Parcelas no cartão" error={e.max_installments?.message} htmlFor="iv-inst"><Input id="iv-inst" type="number" min={1} max={12} {...register('max_installments')} /></Field>
        </div>
        <fieldset className="space-y-2.5">
          <legend className="mb-2.5 text-sm font-medium">Formas de pagamento</legend>
          <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-gold" {...register('allow_pix')} /> PIX</label>
          <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-gold" {...register('allow_card')} /> Cartão</label>
          {e.allow_card && <p className="text-xs text-destructive">{e.allow_card.message}</p>}
        </fieldset>
        <label className="flex items-center gap-2.5 text-sm"><input type="checkbox" className="size-4 accent-gold" {...register('send_notification')} /> Enviar o link por e-mail ao cliente</label>
        <Field label="Condições de pagamento" hint="O cliente vê este texto." htmlFor="iv-cond"><Textarea id="iv-cond" rows={2} {...register('payment_conditions')} /></Field>
        <Field label="Observações internas" hint="Só a equipe vê." htmlFor="iv-notes"><Textarea id="iv-notes" rows={2} {...register('notes')} /></Field>
      </MoreFields>
    </FormDialog>
  )
}

function toNumber(v: unknown) {
  const n = Number(normalizeMoney(String(v ?? '')))
  return Number.isFinite(n) ? n : 0
}

export function InvoiceDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: ['admin-invoice', id], queryFn: () => api<Invoice>(`/api/admin/invoices/${id}/`) })
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-invoice', id] })
    queryClient.invalidateQueries({ queryKey: ['admin-invoices'] })
  }
  const payable = data && ['pending', 'overdue'].includes(data.status)
  const message = data ? `Olá! Segue o link para pagamento da cobrança ${data.number} (${formatMoney(data.total)}) da SKY TECH: ${data.public_url}` : ''
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="money">{data?.number ?? 'Cobrança'}</DialogTitle>
          <DialogDescription>{data?.description}</DialogDescription>
        </DialogHeader>
        {!data ? <LoadingRows rows={3} /> : (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto text-sm">
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div><dt className="text-muted-foreground">Cliente</dt><dd>{data.customer_name}</dd></div>
              <div><dt className="text-muted-foreground">Vencimento</dt><dd>{formatDate(data.due_date)}</dd></div>
              <div><dt className="text-muted-foreground">Total</dt><dd><Money value={data.total} /></dd></div>
              <div><dt className="text-muted-foreground">Status</dt><dd><StatusBadge status={data.status} /></dd></div>
            </dl>
            {payable && (
              <div className="rounded-lg border border-border bg-muted/40 p-3">
                <p className="text-xs text-muted-foreground">Link de pagamento</p>
                <p className="font-mono mt-1 break-all text-xs">{data.public_url}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <CopyButton value={data.public_url} label="Copiar link" />
                  <Button asChild variant="outline">
                    <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer noopener"><MessageCircle /> WhatsApp</a>
                  </Button>
                  {can('invoices.manage') && (
                    <Button variant="outline" onClick={() => api(`/api/admin/invoices/${id}/resend/`, { method: 'POST' }).then(() => toast.success('E-mail reenviado')).catch(toastError)}>
                      <Send /> Reenviar e-mail
                    </Button>
                  )}
                  {can('invoices.manage') && (
                    <ConfirmDialog
                      title="Cancelar cobrança?"
                      description="O link deixará de aceitar pagamentos. PIX pendentes serão cancelados no Mercado Pago."
                      destructive
                      confirmLabel="Cancelar cobrança"
                      trigger={<Button variant="destructive"><Ban /> Cancelar</Button>}
                      onConfirm={() => api(`/api/admin/invoices/${id}/cancel/`, { method: 'POST' }).then(() => { toast.success('Cobrança cancelada'); refresh() }).catch(toastError)}
                    />
                  )}
                </div>
              </div>
            )}
            <section>
              <h3 className="mb-2 font-semibold">Pagamentos</h3>
              {!data.payments?.length ? <p className="text-muted-foreground">Nenhuma tentativa de pagamento.</p> : data.payments.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border py-2">
                  <span>{formatDateTime(p.created_at)}</span>
                  <span>{METHOD_LABEL[p.method] ?? p.method}{p.installments > 1 && ` · ${p.installments}x`}</span>
                  <Money value={p.amount} />
                  <StatusBadge status={p.status} />
                </div>
              ))}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
