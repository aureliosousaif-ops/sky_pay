import type { ReactNode } from 'react'

import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { cn } from '@/lib/utils'

import { EmptyState, ErrorState, LoadingRows } from './states'

export type Column<T> = { key: string; header: string; cell: (row: T) => ReactNode; className?: string }

export function DataTable<T extends { id: number | string }>({
  columns,
  rows,
  loading,
  error,
  onRetry,
  empty = 'Nenhum registro encontrado.',
  onRowClick,
}: {
  columns: Column<T>[]
  rows?: T[]
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  empty?: string
  onRowClick?: (row: T) => void
}) {
  if (loading) return <LoadingRows />
  if (error) return <ErrorState onRetry={onRetry} message={error instanceof Error ? error.message : undefined} />
  if (!rows?.length) return <EmptyState title={empty} />
  return (
    <div className="overflow-x-auto sky-card">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {columns.map((c) => (
              <TableHead key={c.key} className={cn('h-11 text-[13px] font-medium text-muted-foreground', c.className)}>
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              key={row.id}
              className={cn(onRowClick && 'cursor-pointer')}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              onKeyDown={onRowClick ? (e) => e.key === 'Enter' && onRowClick(row) : undefined}
              tabIndex={onRowClick ? 0 : undefined}
            >
              {columns.map((c) => (
                <TableCell key={c.key} className={cn('py-3', c.className)}>
                  {c.cell(row)}
                </TableCell>
              ))}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  )
}
