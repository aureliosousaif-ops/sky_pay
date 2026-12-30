import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { PageHeader, Pagination } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDateTime } from '@/lib/format'

import { SearchBox } from './Customers'

type AuditLog = { id: number; actor_email: string | null; action: string; entity: string; entity_id: string; changes: Record<string, unknown>; ip_address: string | null; created_at: string }

export default function Audit() {
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['audit', page, search],
    queryFn: () => api<Paginated<AuditLog>>(`/api/admin/audit-logs/${qs({ page, search })}`),
  })
  return (
    <>
      <PageHeader title="Auditoria" description="Registro imutável das ações no sistema. Segredos nunca são gravados." />
      <SearchBox value={search} onChange={(v) => { setSearch(v); setPage(1) }} placeholder="Ação, entidade ou ID…" />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        columns={[
          { key: 'd', header: 'Data', cell: (a) => formatDateTime(a.created_at) },
          { key: 'u', header: 'Usuário', cell: (a) => a.actor_email ?? 'sistema' },
          { key: 'a', header: 'Ação', cell: (a) => <span className="font-mono text-xs">{a.action}</span> },
          { key: 'e', header: 'Entidade', cell: (a) => `${a.entity} #${a.entity_id}` },
          { key: 'c', header: 'Detalhes', cell: (a) => <span className="font-mono line-clamp-2 max-w-sm text-xs text-muted-foreground">{Object.keys(a.changes).length ? JSON.stringify(a.changes) : '—'}</span> },
          { key: 'ip', header: 'IP', cell: (a) => a.ip_address ?? '—' },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </>
  )
}
