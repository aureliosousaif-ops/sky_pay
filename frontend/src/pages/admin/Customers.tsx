import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { useAuth } from '@/auth/AuthProvider'
import { Field, Money, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDate } from '@/lib/format'
import type { Contract, Customer, Invoice, Subscription } from '@/lib/types'

const schema = z.object({
  name: z.string().trim().min(2, 'Obrigatório'),
  email: z.email('E-mail inválido'),
  document: z.string().trim().max(18).optional(),
  phone: z.string().trim().max(30).optional(),
  zip_code: z.string().trim().max(9).optional(),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(80).optional(),
  state: z.string().trim().max(2).optional(),
  notes: z.string().optional(),
  is_active: z.boolean(),
})
type Form = z.infer<typeof schema>

export default function Customers() {
  const { can } = useAuth()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Customer | 'new' | null>(null)
  const [viewing, setViewing] = useState<number | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-customers', page, search],
    queryFn: () => api<Paginated<Customer>>(`/api/admin/customers/${qs({ page, search })}`),
  })
  return (
    <>
      <PageHeader title="Clientes" actions={can('customers.manage') && <Button onClick={() => setEditing('new')}><Plus /> Novo cliente</Button>} />
      <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Buscar por nome, e-mail, documento…" />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        onRowClick={(c) => setViewing(c.id)}
        columns={[
          { key: 'name', header: 'Nome', cell: (c) => <span className="font-medium">{c.name}</span> },
          { key: 'email', header: 'E-mail', cell: (c) => c.email },
          { key: 'doc', header: 'Documento', cell: (c) => c.document || '—' },
          { key: 'acc', header: 'Conta', cell: (c) => (c.has_account ? 'Sim' : 'Não') },
          { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.is_active ? 'active' : 'inactive'} /> },
          {
            key: 'edit',
            header: '',
            className: 'text-right',
            cell: (c) =>
              can('customers.manage') && (
                <Button size="icon-sm" variant="ghost" aria-label={`Editar ${c.name}`} onClick={(e) => { e.stopPropagation(); setEditing(c) }}>
                  <Pencil />
                </Button>
              ),
          },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {editing && <CustomerForm customer={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {viewing && <CustomerSummary id={viewing} onClose={() => setViewing(null)} />}
    </>
  )
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const [local, setLocal] = useState(value)
  return (
    <form className="mb-4 flex max-w-md gap-2" onSubmit={(e) => { e.preventDefault(); onChange(local) }} role="search">
      <Input value={local} onChange={(e) => setLocal(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
      <Button type="submit" variant="outline" size="icon" aria-label="Buscar"><Search /></Button>
    </form>
  )
}

function CustomerForm({ customer, onClose }: { customer: Customer | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { register, handleSubmit, formState } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: customer ?? { name: '', email: '', is_active: true },
  })
  const mutation = useMutation({
    mutationFn: (v: Form) => api(customer ? `/api/admin/customers/${customer.id}/` : '/api/admin/customers/', { method: customer ? 'PATCH' : 'POST', body: v }),
    onSuccess: () => {
      toast.success('Cliente salvo')
      queryClient.invalidateQueries({ queryKey: ['admin-customers'] })
      onClose()
    },
    onError: toastError,
  })
  const e = formState.errors
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader><DialogTitle>{customer ? 'Editar cliente' : 'Novo cliente'}</DialogTitle></DialogHeader>
        <form className="max-h-[70vh] space-y-4 overflow-y-auto pr-1" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" error={e.name?.message} htmlFor="cu-name"><Input id="cu-name" {...register('name')} /></Field>
            <Field label="E-mail" error={e.email?.message} htmlFor="cu-email"><Input id="cu-email" type="email" {...register('email')} /></Field>
            <Field label="CPF/CNPJ" htmlFor="cu-doc"><Input id="cu-doc" {...register('document')} /></Field>
            <Field label="Telefone/WhatsApp" htmlFor="cu-phone"><Input id="cu-phone" {...register('phone')} /></Field>
            <Field label="CEP" htmlFor="cu-zip"><Input id="cu-zip" {...register('zip_code')} /></Field>
            <Field label="Cidade" htmlFor="cu-city"><Input id="cu-city" {...register('city')} /></Field>
            <Field label="Endereço" htmlFor="cu-addr"><Input id="cu-addr" {...register('address')} /></Field>
            <Field label="UF" error={e.state?.message} htmlFor="cu-uf"><Input id="cu-uf" maxLength={2} {...register('state')} /></Field>
          </div>
          <Field label="Observações" htmlFor="cu-notes"><Textarea id="cu-notes" rows={3} {...register('notes')} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-gold" {...register('is_active')} /> Ativo</label>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function CustomerSummary({ id, onClose }: { id: number; onClose: () => void }) {
  const { data } = useQuery({
    queryKey: ['admin-customer-summary', id],
    queryFn: () => api<{ customer: Customer; invoices: Invoice[]; subscriptions: Subscription[]; contracts: Contract[] }>(`/api/admin/customers/${id}/summary/`),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl">
        <DialogHeader><DialogTitle>{data?.customer.name ?? 'Cliente'}</DialogTitle></DialogHeader>
        {!data ? <LoadingRows rows={3} /> : (
          <div className="max-h-[70vh] space-y-6 overflow-y-auto text-sm">
            <p className="text-muted-foreground">{data.customer.email} · {data.customer.phone || 'sem telefone'} · {data.customer.document || 'sem documento'}</p>
            <section>
              <h3 className="mb-2 font-semibold">Cobranças</h3>
              {data.invoices.length === 0 ? <p className="text-muted-foreground">Nenhuma.</p> : data.invoices.map((i) => (
                <div key={i.id} className="flex flex-wrap justify-between gap-2 border-b border-border py-2">
                  <span className="money">{i.number}</span><span className="flex-1 truncate px-2">{i.description}</span>
                  <span>{formatDate(i.due_date)}</span><Money value={i.total} /><StatusBadge status={i.status} />
                </div>
              ))}
            </section>
            <section>
              <h3 className="mb-2 font-semibold">Assinaturas</h3>
              {data.subscriptions.length === 0 ? <p className="text-muted-foreground">Nenhuma.</p> : data.subscriptions.map((s) => (
                <div key={s.id} className="flex justify-between gap-2 border-b border-border py-2"><span>{s.service_name}</span><Money value={s.amount} /><StatusBadge status={s.status} /></div>
              ))}
            </section>
            <section>
              <h3 className="mb-2 font-semibold">Contratos</h3>
              {data.contracts.length === 0 ? <p className="text-muted-foreground">Nenhum.</p> : data.contracts.map((c) => (
                <div key={c.id} className="flex justify-between gap-2 border-b border-border py-2"><span>{c.service_name}</span><span>{formatDate(c.start_date)}</span><StatusBadge status={c.status} /></div>
              ))}
            </section>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
