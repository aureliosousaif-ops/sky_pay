import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { useAuth } from '@/auth/AuthProvider'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Field, Money, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { BILLING_TYPE_LABEL } from '@/lib/format'
import type { Service } from '@/lib/types'

import { SearchBox } from './Customers'

const schema = z.object({
  name: z.string().trim().min(2, 'Obrigatório'),
  description: z.string().optional(),
  category: z.string().trim().max(80).optional(),
  price: z.string().regex(/^\d+(\.\d{1,2})?$/, 'Use formato 1500.00'),
  billing_type: z.enum(['one_time', 'monthly', 'subscription']),
  frequency: z.coerce.number().int().min(1),
  frequency_type: z.enum(['days', 'months']),
  max_installments: z.coerce.number().int().min(1).max(12),
  status: z.enum(['active', 'inactive']),
  commercial_terms: z.string().optional(),
})
type Form = z.input<typeof schema>

export default function Services() {
  const { can } = useAuth()
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Service | 'new' | null>(null)
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['admin-services', page, search],
    queryFn: () => api<Paginated<Service>>(`/api/admin/services/${qs({ page, search })}`),
  })
  const manage = can('services.manage')
  return (
    <>
      <PageHeader title="Serviços" description="Catálogo SKY TECH: pagamento único, mensalidade ou assinatura." actions={manage && <Button onClick={() => setEditing('new')}><Plus /> Novo serviço</Button>} />
      <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Buscar serviço…" />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        columns={[
          { key: 'name', header: 'Serviço', cell: (s) => <div><p className="font-medium">{s.name}</p><p className="text-xs text-muted-foreground">{s.category}</p></div> },
          { key: 'type', header: 'Tipo', cell: (s) => BILLING_TYPE_LABEL[s.billing_type] },
          { key: 'price', header: 'Preço', cell: (s) => <Money value={s.price} /> },
          { key: 'inst', header: 'Parcelas', cell: (s) => `até ${s.max_installments}x` },
          { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} /> },
          {
            key: 'actions',
            header: '',
            className: 'text-right',
            cell: (s) =>
              manage && (
                <div className="flex justify-end gap-1">
                  <Button size="icon-sm" variant="ghost" aria-label={`Editar ${s.name}`} onClick={() => setEditing(s)}><Pencil /></Button>
                  <ConfirmDialog
                    title="Excluir serviço?"
                    description="Serviços com cobranças, contratos ou assinaturas não podem ser excluídos — desative-os."
                    destructive
                    confirmLabel="Excluir"
                    trigger={<Button size="icon-sm" variant="ghost" aria-label={`Excluir ${s.name}`}><Trash2 /></Button>}
                    onConfirm={async () => {
                      try {
                        await api(`/api/admin/services/${s.id}/`, { method: 'DELETE' })
                        toast.success('Serviço excluído')
                        queryClient.invalidateQueries({ queryKey: ['admin-services'] })
                      } catch (e) {
                        toastError(e)
                      }
                    }}
                  />
                </div>
              ),
          },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
      {editing && <ServiceForm service={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

function ServiceForm({ service, onClose }: { service: Service | null; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { register, handleSubmit, formState, watch } = useForm<Form>({
    resolver: zodResolver(schema),
    defaultValues: service
      ? { ...service, description: service.description, commercial_terms: service.commercial_terms }
      : { name: '', price: '', billing_type: 'one_time', frequency: 1, frequency_type: 'months', max_installments: 1, status: 'active' },
  })
  const mutation = useMutation({
    mutationFn: (v: Form) => api(service ? `/api/admin/services/${service.id}/` : '/api/admin/services/', { method: service ? 'PATCH' : 'POST', body: schema.parse(v) }),
    onSuccess: () => {
      toast.success('Serviço salvo')
      queryClient.invalidateQueries({ queryKey: ['admin-services'] })
      onClose()
    },
    onError: toastError,
  })
  const e = formState.errors
  const recurring = watch('billing_type') !== 'one_time'
  const select = 'h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm'
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle>{service ? 'Editar serviço' : 'Novo serviço'}</DialogTitle></DialogHeader>
        <form className="max-h-[70vh] space-y-4 overflow-y-auto pr-1" onSubmit={handleSubmit((v) => mutation.mutate(v))} noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome" error={e.name?.message} htmlFor="sv-name"><Input id="sv-name" {...register('name')} /></Field>
            <Field label="Categoria" htmlFor="sv-cat"><Input id="sv-cat" {...register('category')} /></Field>
            <Field label="Preço (R$)" error={e.price?.message} htmlFor="sv-price"><Input id="sv-price" inputMode="decimal" className="money" {...register('price')} /></Field>
            <Field label="Tipo de cobrança" htmlFor="sv-type">
              <select id="sv-type" className={select} {...register('billing_type')}>
                <option value="one_time">Pagamento único</option>
                <option value="monthly">Mensalidade</option>
                <option value="subscription">Assinatura recorrente</option>
              </select>
            </Field>
            {recurring && (
              <>
                <Field label="Frequência" htmlFor="sv-freq"><Input id="sv-freq" type="number" min={1} {...register('frequency')} /></Field>
                <Field label="Unidade" htmlFor="sv-ftype">
                  <select id="sv-ftype" className={select} {...register('frequency_type')}>
                    <option value="months">Meses</option>
                    <option value="days">Dias</option>
                  </select>
                </Field>
              </>
            )}
            <Field label="Parcelas máximas" error={e.max_installments?.message} htmlFor="sv-inst"><Input id="sv-inst" type="number" min={1} max={12} {...register('max_installments')} /></Field>
            <Field label="Status" htmlFor="sv-status">
              <select id="sv-status" className={select} {...register('status')}>
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </Field>
          </div>
          <Field label="Descrição" htmlFor="sv-desc"><Textarea id="sv-desc" rows={3} {...register('description')} /></Field>
          <Field label="Condições comerciais" htmlFor="sv-terms"><Textarea id="sv-terms" rows={3} {...register('commercial_terms')} /></Field>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
