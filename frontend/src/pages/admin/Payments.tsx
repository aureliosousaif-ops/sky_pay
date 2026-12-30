import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { RefreshCw, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { useAuth } from '@/auth/AuthProvider'
import { Field, Money, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDateTime, METHOD_LABEL } from '@/lib/format'
import type { Payment, Refund } from '@/lib/types'
import { StatusFilter } from '@/pages/customer/CustomerPages'

import { SearchBox } from './Customers'

export default function Payments() {
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState<number | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-payments', page, status, search],
    queryFn: () => api<Paginated<Payment>>(`/api/admin/payments/${qs({ page, status, search })}`),
  })
  return (
    <>
      <PageHeader title="Pagamentos" description="Status sempre conciliado com a API oficial do Mercado Pago." />
      <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Cobrança, cliente ou ID Mercado Pago…" />
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'approved', 'pending', 'in_process', 'rejected', 'partially_refunded', 'refunded']} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        onRowClick={(p) => setViewing(p.id)}
        columns={[
          { key: 'd', header: 'Data', cell: (p) => formatDateTime(p.created_at) },
          { key: 'i', header: 'Cobrança', cell: (p) => <span className="money text-sm">{p.invoice_number}</span> },
          { key: 'c', header: 'Cliente', cell: (p) => p.customer_name },
          { key: 'm', header: 'Meio', cell: (p) => `${METHOD_LABEL[p.method] ?? p.method}${p.installments > 1 ? ` · ${p.installments}x` : ''}` },
          { key: 'a', header: 'Valor', cell: (p) => <Money value={p.amount} /> },
          { key: 's', header: 'Status', cell: (p) => <StatusBadge status={p.status} /> },
          { key: 'e', header: 'Ambiente', cell: (p) => <span className="text-xs text-muted-foreground">{p.environment}</span> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {viewing && <PaymentDetail id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

function PaymentDetail({ id, onClose }: { id: number; onClose: () => void }) {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const { data } = useQuery({ queryKey: ['admin-payment', id], queryFn: () => api<Payment>(`/api/admin/payments/${id}/`) })
  const [refundOpen, setRefundOpen] = useState(false)
  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-payment', id] })
    queryClient.invalidateQueries({ queryKey: ['admin-payments'] })
  }
  const sync = useMutation({
    mutationFn: () => api(`/api/admin/payments/${id}/sync/`, { method: 'POST' }),
    onSuccess: () => { toast.success('Status consultado no Mercado Pago'); invalidate() },
    onError: toastError,
  })
  const refundable = data && ['approved', 'partially_refunded'].includes(data.status) && Number(data.refundable_amount) > 0
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Pagamento #{id}</DialogTitle>
          <DialogDescription>{data && `Cobrança ${data.invoice_number} · ${data.customer_name}`}</DialogDescription>
        </DialogHeader>
        {!data ? <LoadingRows rows={3} /> : (
          <div className="max-h-[70vh] space-y-5 overflow-y-auto text-sm">
            {data.status_detail === 'duplicate_needs_refund' && (
              <p className="rounded-lg border border-warning/30 bg-warning/10 p-3 text-warning">Pagamento duplicado: a cobrança já estava paga. Avalie o estorno.</p>
            )}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div><dt className="text-muted-foreground">Status</dt><dd><StatusBadge status={data.status} /> <span className="text-xs text-muted-foreground">{data.status_detail}</span></dd></div>
              <div><dt className="text-muted-foreground">Valor</dt><dd><Money value={data.amount} /></dd></div>
              <div><dt className="text-muted-foreground">Pago</dt><dd><Money value={data.paid_amount} /></dd></div>
              <div><dt className="text-muted-foreground">Taxa estimada</dt><dd><Money value={data.fee_amount} /></dd></div>
              <div><dt className="text-muted-foreground">Líquido estimado</dt><dd><Money value={data.net_amount} /></dd></div>
              <div><dt className="text-muted-foreground">Estornado</dt><dd><Money value={data.refunded_amount} /></dd></div>
              <div className="col-span-2 sm:col-span-3"><dt className="text-muted-foreground">Order / Pagamento MP</dt><dd className="font-mono break-all text-xs">{data.gateway_order_id ?? '—'} / {data.gateway_payment_id || '—'}</dd></div>
            </dl>
            <div className="flex flex-wrap gap-2">
              {data.gateway_order_id && (
                <Button variant="outline" disabled={sync.isPending} onClick={() => sync.mutate()}><RefreshCw className={sync.isPending ? 'animate-spin' : ''} /> Consultar no Mercado Pago</Button>
              )}
              {refundable && can('refunds.manage') && <Button variant="destructive" onClick={() => setRefundOpen(true)}><Undo2 /> Estornar</Button>}
            </div>
            <section>
              <h3 className="mb-2 font-semibold">Histórico de status</h3>
              {data.history?.map((h, i) => (
                <div key={i} className="flex flex-wrap justify-between gap-2 border-b border-border py-2">
                  <span>{formatDateTime(h.created_at)}</span>
                  <span>{h.from_status || '—'} → <strong>{h.to_status}</strong></span>
                  <span className="text-xs text-muted-foreground">{h.source}{h.status_detail && ` · ${h.status_detail}`}</span>
                </div>
              ))}
            </section>
          </div>
        )}
        {refundOpen && data && <RefundDialog payment={data} onClose={() => setRefundOpen(false)} onDone={invalidate} />}
      </DialogContent>
    </Dialog>
  )
}

function RefundDialog({ payment, onClose, onDone }: { payment: Payment; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(payment.refundable_amount)
  const [reason, setReason] = useState('')
  const valid = /^\d+(\.\d{1,2})?$/.test(amount) && Number(amount) > 0 && Number(amount) <= Number(payment.refundable_amount) && reason.trim().length >= 3
  const mutation = useMutation({
    mutationFn: () => api(`/api/admin/payments/${payment.id}/refund/`, { method: 'POST', body: { amount, reason } }),
    onSuccess: () => { toast.success('Estorno realizado'); onDone(); onClose() },
    onError: toastError,
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Estornar pagamento</DialogTitle>
          <DialogDescription>Disponível para estorno: <Money value={payment.refundable_amount} />. A operação é enviada ao Mercado Pago e não pode ser desfeita.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <Field label="Valor (R$)" htmlFor="rf-amt"><Input id="rf-amt" className="money" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Motivo" htmlFor="rf-reason"><Textarea id="rf-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <Button variant="destructive" className="w-full" disabled={!valid || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Processando…' : 'Confirmar estorno'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

export function Refunds() {
  const [page, setPage] = useState(1)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-refunds', page],
    queryFn: () => api<Paginated<Refund>>(`/api/admin/refunds/${qs({ page })}`),
  })
  return (
    <>
      <PageHeader title="Estornos" description="Estornos são iniciados pelo detalhe do pagamento." />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhum estorno realizado."
        columns={[
          { key: 'd', header: 'Data', cell: (r) => formatDateTime(r.created_at) },
          { key: 'i', header: 'Cobrança', cell: (r) => <span className="money text-sm">{r.invoice_number}</span> },
          { key: 'a', header: 'Valor', cell: (r) => <Money value={r.amount} /> },
          { key: 'r', header: 'Motivo', cell: (r) => <span className="line-clamp-1">{r.reason}</span> },
          { key: 'u', header: 'Solicitado por', cell: (r) => r.requested_by_email ?? '—' },
          { key: 's', header: 'Status', cell: (r) => <span title={r.error_message}><StatusBadge status={r.status} /></span> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </>
  )
}
