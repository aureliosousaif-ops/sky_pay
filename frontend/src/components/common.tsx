import { Check, Copy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { toast } from 'sonner'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { formatMoney, STATUS } from '@/lib/format'
import { cn } from '@/lib/utils'

const TONE: Record<string, string> = {
  success: 'border-success/30 bg-success/10 text-success',
  warning: 'border-warning/30 bg-warning/10 text-warning',
  danger: 'border-destructive/30 bg-destructive/10 text-destructive',
  info: 'border-primary/40 bg-primary/10 text-gold',
  neutral: 'border-border bg-muted text-muted-foreground',
}

export function StatusBadge({ status, label }: { status: string; label?: string }) {
  const info = STATUS[status] ?? { label: status, tone: 'neutral' }
  return (
    <Badge variant="outline" className={cn('font-medium', TONE[info.tone])}>
      {label ?? info.label}
    </Badge>
  )
}

export function Money({ value, className }: { value: string | number | null | undefined; className?: string }) {
  return <span className={cn('money', className)}>{formatMoney(value)}</span>
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-3xl font-bold tracking-[-0.045em] sm:text-4xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function CopyButton({ value, label = 'Copiar', className }: { value: string; label?: string; className?: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <Button
      type="button"
      variant="outline"
      className={className}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          setCopied(true)
          toast.success('Copiado para a área de transferência')
          setTimeout(() => setCopied(false), 2000)
        } catch {
          toast.error('Não foi possível copiar. Selecione e copie manualmente.')
        }
      }}
    >
      {copied ? <Check /> : <Copy />} {copied ? 'Copiado' : label}
    </Button>
  )
}

export function Logo({ className, compact, size = 'sm' }: { className?: string; compact?: boolean; size?: 'sm' | 'lg' }) {
  return (
    <span className={cn('inline-flex items-center gap-2.5', className)}>
      <img
        src="/logo-skytech-480.webp"
        srcSet="/logo-skytech-480.webp 480w, /logo-skytech-960.webp 960w"
        sizes={size === 'lg' ? '(min-width: 640px) 300px, 230px' : '100px'}
        alt="Sky Tech"
        width={480}
        height={157}
        className={cn('w-auto select-none', size === 'lg' ? 'h-[75px] sm:h-[98px]' : 'h-8')}
        draggable={false}
      />
      {!compact && (
        <span className="rounded-full border border-gold/45 bg-gold/[0.06] px-2 py-0.5 font-heading text-[10px] font-semibold tracking-[0.2em] text-gold">
          PAY
        </span>
      )}
    </span>
  )
}

export function StatCard({ label, value, hint, money = true }: { label: string; value: string | number; hint?: string; money?: boolean }) {
  return (
    <div className="sky-card p-4 sm:p-5">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className={cn('mt-3 text-2xl font-semibold tracking-[-0.03em] sm:text-[1.75rem]', money && 'money')}>{money ? formatMoney(value) : value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  )
}

export function Field({ label, error, children, hint, htmlFor }: { label: string; error?: string; children: ReactNode; hint?: string; htmlFor?: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
      </label>
      {children}
      {hint && !error && <p className="text-xs text-muted-foreground">{hint}</p>}
      {error && (
        <p className="text-xs text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}

export function Pagination({ page, count, pageSize = 20, onChange }: { page: number; count: number; pageSize?: number; onChange: (p: number) => void }) {
  const pages = Math.max(1, Math.ceil(count / pageSize))
  if (pages <= 1) return null
  return (
    <div className="mt-4 flex items-center justify-between text-sm text-muted-foreground">
      <span>
        Página {page} de {pages} · {count} registros
      </span>
      <div className="flex gap-2">
        <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          Anterior
        </Button>
        <Button variant="outline" size="sm" disabled={page >= pages} onClick={() => onChange(page + 1)}>
          Próxima
        </Button>
      </div>
    </div>
  )
}
