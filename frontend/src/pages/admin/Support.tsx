import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { toast } from 'sonner'

import { PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import type { CancellationRequest } from '@/lib/types'

type Contact = { id: number; name: string; email: string; phone: string; subject: string; message: string; invoice_number: string; status: string; created_at: string }
type Notification = { id: number; event: string; channel: string; recipient: string; subject: string; status: string; error: string; created_at: string }

export default function Support() {
  return (
    <>
      <PageHeader title="Atendimento" description="Solicitações de cancelamento, mensagens de contato e notificações enviadas." />
      <Tabs defaultValue="cancel">
        <TabsList>
          <TabsTrigger value="cancel">Cancelamentos</TabsTrigger>
          <TabsTrigger value="contact">Contato</TabsTrigger>
          <TabsTrigger value="notifications">Notificações</TabsTrigger>
        </TabsList>
        <TabsContent value="cancel" className="mt-4"><Cancellations /></TabsContent>
        <TabsContent value="contact" className="mt-4"><Contacts /></TabsContent>
        <TabsContent value="notifications" className="mt-4"><Notifications /></TabsContent>
      </Tabs>
    </>
  )
}

function Cancellations() {
  const [page, setPage] = useState(1)
  const [selected, setSelected] = useState<CancellationRequest | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-cancellations', page],
    queryFn: () => api<Paginated<CancellationRequest>>(`/api/admin/cancellation-requests/${qs({ page })}`),
  })
  return (
    <>
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma solicitação."
        onRowClick={(c) => c.status === 'open' && setSelected(c)}
        columns={[
          { key: 'd', header: 'Data', cell: (c) => formatDateTime(c.created_at) },
          { key: 'c', header: 'Cliente', cell: (c) => c.customer_name },
          { key: 'i', header: 'Item', cell: (c) => c.subscription_service ?? `Contrato #${c.contract}` },
          { key: 'r', header: 'Motivo', cell: (c) => <span className="line-clamp-1 max-w-xs">{c.reason}</span> },
          { key: 's', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {selected && <HandleCancellation request={selected} onClose={() => setSelected(null)} />}
    </>
  )
}

function HandleCancellation({ request, onClose }: { request: CancellationRequest; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [response, setResponse] = useState('')
  const mutation = useMutation({
    mutationFn: (action: 'approve' | 'reject') => api(`/api/admin/cancellation-requests/${request.id}/${action}/`, { method: 'POST', body: { response } }),
    onSuccess: () => { toast.success('Solicitação analisada'); queryClient.invalidateQueries({ queryKey: ['admin-cancellations'] }); onClose() },
    onError: toastError,
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Solicitação de {request.customer_name}</DialogTitle>
          <DialogDescription>{request.subscription_service ?? `Contrato #${request.contract}`}</DialogDescription>
        </DialogHeader>
        <p className="rounded-lg bg-muted p-3 text-sm">{request.reason}</p>
        <Textarea placeholder="Resposta ao cliente" rows={3} value={response} onChange={(e) => setResponse(e.target.value)} aria-label="Resposta" />
        <p className="text-xs text-muted-foreground">Aprovar cancela a assinatura (inclusive no Mercado Pago) ou encerra o contrato.</p>
        <div className="flex gap-2">
          <Button variant="destructive" disabled={mutation.isPending} onClick={() => mutation.mutate('approve')}>Aprovar cancelamento</Button>
          <Button variant="outline" disabled={mutation.isPending} onClick={() => mutation.mutate('reject')}>Recusar</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Contacts() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Contact | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-contacts', page],
    queryFn: () => api<Paginated<Contact>>(`/api/admin/contact-messages/${qs({ page })}`),
  })
  const setStatus = (c: Contact, status: string) =>
    api(`/api/admin/contact-messages/${c.id}/`, { method: 'PATCH', body: { status } })
      .then(() => { queryClient.invalidateQueries({ queryKey: ['admin-contacts'] }); setOpen(null) })
      .catch(toastError)
  return (
    <>
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma mensagem."
        onRowClick={setOpen}
        columns={[
          { key: 'd', header: 'Data', cell: (c) => formatDateTime(c.created_at) },
          { key: 'n', header: 'Nome', cell: (c) => c.name },
          { key: 'a', header: 'Assunto', cell: (c) => c.subject },
          { key: 's', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{open.subject}</DialogTitle>
              <DialogDescription>{open.name} · {open.email} {open.phone && `· ${open.phone}`} {open.invoice_number && `· ${open.invoice_number}`}</DialogDescription>
            </DialogHeader>
            <p className="text-sm whitespace-pre-wrap">{open.message}</p>
            <div className="flex flex-wrap gap-2">
              <Button asChild><a href={`mailto:${open.email}?subject=${encodeURIComponent(`Re: ${open.subject}`)}`}>Responder por e-mail</a></Button>
              <Button variant="outline" onClick={() => setStatus(open, 'answered')}>Marcar respondido</Button>
              <Button variant="ghost" onClick={() => setStatus(open, 'closed')}>Fechar</Button>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  )
}

function Notifications() {
  const [page, setPage] = useState(1)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-notifications', page],
    queryFn: () => api<Paginated<Notification>>(`/api/admin/notifications/${qs({ page })}`),
  })
  return (
    <>
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma notificação enviada."
        columns={[
          { key: 'd', header: 'Data', cell: (n) => formatDateTime(n.created_at) },
          { key: 'e', header: 'Evento', cell: (n) => n.subject },
          { key: 'r', header: 'Destinatário', cell: (n) => n.recipient },
          { key: 'c', header: 'Canal', cell: (n) => n.channel },
          { key: 's', header: 'Status', cell: (n) => <span title={n.error}><StatusBadge status={n.status} /></span> },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </>
  )
}
