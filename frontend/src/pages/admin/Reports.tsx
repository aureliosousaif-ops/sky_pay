import { useQuery } from '@tanstack/react-query'
import { FileDown, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'

import { Field, PageHeader } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toastError } from '@/hooks/useMutationToast'
import { api, download, qs } from '@/lib/api'
import { formatMoney, todayISO } from '@/lib/format'
import type { Report } from '@/lib/types'
import { cn } from '@/lib/utils'

const MONEY_COLUMNS = /recebido|taxa|estorno|líquido|total|valor/i

export default function Reports() {
  const [slug, setSlug] = useState('revenue')
  const [start, setStart] = useState(todayISO(-30))
  const [end, setEnd] = useState(todayISO())
  const list = useQuery({ queryKey: ['reports'], queryFn: () => api<{ slug: string; title: string }[]>('/api/admin/reports/') })
  const report = useQuery({
    queryKey: ['report', slug, start, end],
    queryFn: () => api<Report>(`/api/admin/reports/${slug}/${qs({ start, end })}`),
    enabled: !!start && !!end,
  })
  const rows = report.data?.rows.map((r, i) => ({ id: i, cells: r })) ?? []
  const params = qs({ start, end })
  return (
    <>
      <PageHeader
        title="Relatórios"
        description="Baseados no livro-razão de transações confirmadas. Taxas são estimadas conforme configuração."
        actions={
          <>
            <Button variant="outline" onClick={() => download(`/api/admin/reports/${slug}/${params}&export=csv`, `${slug}-${start}-${end}.csv`).catch(toastError)}><FileSpreadsheet /> CSV</Button>
            <Button variant="outline" onClick={() => download(`/api/admin/reports/${slug}/${params}&export=pdf`, `${slug}-${start}-${end}.pdf`).catch(toastError)}><FileDown /> PDF</Button>
          </>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Relatórios">
        {list.data?.map((r) => (
          <Button key={r.slug} size="sm" role="tab" aria-selected={slug === r.slug} variant={slug === r.slug ? 'default' : 'outline'} onClick={() => setSlug(r.slug)}>
            {r.title}
          </Button>
        ))}
      </div>
      <div className="mb-6 flex flex-wrap gap-4">
        <Field label="De" htmlFor="rp-start"><Input id="rp-start" type="date" value={start} max={end} onChange={(e) => setStart(e.target.value)} /></Field>
        <Field label="Até" htmlFor="rp-end"><Input id="rp-end" type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} /></Field>
      </div>
      <DataTable
        loading={report.isLoading}
        error={report.error}
        onRetry={() => report.refetch()}
        rows={rows}
        empty="Sem dados no período."
        columns={(report.data?.columns ?? []).map((col, idx) => ({
          key: String(idx),
          header: col,
          className: cn(MONEY_COLUMNS.test(col) && 'text-right'),
          cell: (row: { cells: (string | number)[] }) => {
            const v = row.cells[idx]
            return MONEY_COLUMNS.test(col) && typeof v === 'string' && /^-?\d+\.\d{2}$/.test(v) ? <span className="money">{formatMoney(v)}</span> : v
          },
        }))}
      />
    </>
  )
}
