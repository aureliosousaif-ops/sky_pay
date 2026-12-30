import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { Field, PageHeader, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { toastError } from '@/hooks/useMutationToast'
import { api, type Paginated } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

type PanelUser = { id: number; email: string; full_name: string; role_code: string; is_active: boolean; last_login: string | null }
type Role = { id: number; code: string; name: string; description: string; permissions: string[]; is_staff_role: boolean }
type RolesResponse = { roles: Role[]; available_permissions: Record<string, string> }

export default function Users() {
  const [editing, setEditing] = useState<PanelUser | 'new' | null>(null)
  const users = useQuery({ queryKey: ['panel-users'], queryFn: () => api<Paginated<PanelUser>>('/api/admin/users/?page_size=200') })
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => api<RolesResponse>('/api/admin/roles/') })
  const staffRoles = roles.data?.roles.filter((r) => r.is_staff_role) ?? []
  return (
    <>
      <PageHeader title="Usuários e permissões" description="Equipe com acesso ao painel. Clientes acessam apenas a área do cliente." actions={<Button onClick={() => setEditing('new')}><Plus /> Novo usuário</Button>} />
      <DataTable
        loading={users.isLoading}
        error={users.error}
        onRetry={() => users.refetch()}
        rows={users.data?.results}
        columns={[
          { key: 'n', header: 'Nome', cell: (u) => u.full_name || '—' },
          { key: 'e', header: 'E-mail', cell: (u) => u.email },
          { key: 'r', header: 'Papel', cell: (u) => staffRoles.find((r) => r.code === u.role_code)?.name ?? u.role_code },
          { key: 'l', header: 'Último acesso', cell: (u) => formatDateTime(u.last_login) },
          { key: 's', header: 'Status', cell: (u) => <StatusBadge status={u.is_active ? 'active' : 'inactive'} /> },
          { key: 'a', header: '', className: 'text-right', cell: (u) => <Button size="icon-sm" variant="ghost" aria-label={`Editar ${u.email}`} onClick={() => setEditing(u)}><Pencil /></Button> },
        ]}
      />
      <h2 className="mt-10 mb-3 text-lg font-semibold">Papéis</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {staffRoles.map((role) => <RoleCard key={role.id} role={role} available={roles.data!.available_permissions} />)}
      </div>
      {editing && <UserForm user={editing === 'new' ? null : editing} roles={staffRoles} onClose={() => setEditing(null)} />}
    </>
  )
}

function RoleCard({ role, available }: { role: Role; available: Record<string, string> }) {
  const queryClient = useQueryClient()
  const [perms, setPerms] = useState<string[]>(role.permissions)
  const isAdmin = role.code === 'admin'
  const save = useMutation({
    mutationFn: () => api(`/api/admin/roles/${role.id}/`, { method: 'PATCH', body: { permissions: perms } }),
    onSuccess: () => { toast.success('Permissões atualizadas'); queryClient.invalidateQueries({ queryKey: ['roles'] }) },
    onError: toastError,
  })
  return (
    <section className="sky-card p-5">
      <h3 className="font-semibold">{role.name}</h3>
      <p className="text-sm text-muted-foreground">{isAdmin ? 'Acesso total (não editável).' : role.description}</p>
      {!isAdmin && (
        <>
          <div className="mt-4 grid gap-2 sm:grid-cols-2">
            {Object.entries(available).map(([code, label]) => (
              <label key={code} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="size-4 accent-gold"
                  checked={perms.includes(code)}
                  onChange={(e) => setPerms((p) => (e.target.checked ? [...p, code] : p.filter((x) => x !== code)))}
                />
                {label}
              </label>
            ))}
          </div>
          <Button size="sm" className="mt-4" disabled={save.isPending} onClick={() => save.mutate()}>Salvar permissões</Button>
        </>
      )}
    </section>
  )
}

type UserForm = { email: string; full_name: string; role_code: string; is_active: boolean; password?: string }

function UserForm({ user, roles, onClose }: { user: PanelUser | null; roles: Role[]; onClose: () => void }) {
  const queryClient = useQueryClient()
  const { register, handleSubmit } = useForm<UserForm>({ defaultValues: user ?? { email: '', full_name: '', role_code: 'support', is_active: true } })
  const mutation = useMutation({
    mutationFn: (v: UserForm) => {
      const body = { ...v }
      if (!body.password) delete body.password
      return api(user ? `/api/admin/users/${user.id}/` : '/api/admin/users/', { method: user ? 'PATCH' : 'POST', body })
    },
    onSuccess: () => { toast.success('Usuário salvo'); queryClient.invalidateQueries({ queryKey: ['panel-users'] }); onClose() },
    onError: toastError,
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{user ? 'Editar usuário' : 'Novo usuário'}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={handleSubmit((v) => mutation.mutate(v))}>
          <Field label="Nome" htmlFor="u-name"><Input id="u-name" {...register('full_name')} /></Field>
          <Field label="E-mail" htmlFor="u-email"><Input id="u-email" type="email" required {...register('email')} /></Field>
          <Field label="Papel" htmlFor="u-role">
            <select id="u-role" className="h-10 w-full rounded-lg border border-input bg-input/30 px-3 text-sm" {...register('role_code')}>
              {roles.map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}
            </select>
          </Field>
          <Field label={user ? 'Nova senha (opcional)' : 'Senha'} htmlFor="u-pass" hint="Mínimo 8 caracteres, não use senhas comuns.">
            <Input id="u-pass" type="password" autoComplete="new-password" {...register('password')} />
          </Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-gold" {...register('is_active')} /> Ativo</label>
          <Button type="submit" disabled={mutation.isPending}>{mutation.isPending ? 'Salvando…' : 'Salvar'}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
