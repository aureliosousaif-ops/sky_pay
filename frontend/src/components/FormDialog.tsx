import { ChevronDown } from 'lucide-react'
import { useState, type FormEventHandler, type ReactNode } from 'react'

import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { cn } from '@/lib/utils'

/**
 * Janela de cadastro: cabeçalho fixo, campos que rolam e rodapé sempre visível
 * com a ação principal. Serve para telas baixas (notebook 1366x600).
 */
export function FormDialog({
  title,
  description,
  onClose,
  onSubmit,
  footer,
  children,
  size = 'md',
}: {
  title: string
  description?: string
  onClose: () => void
  onSubmit: FormEventHandler<HTMLFormElement>
  footer: ReactNode
  children: ReactNode
  size?: 'sm' | 'md'
}) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className={cn(
          'flex max-h-[calc(100svh-2rem)] flex-col gap-0 overflow-hidden p-0',
          size === 'sm' ? 'sm:max-w-md' : 'sm:max-w-lg',
        )}
      >
        <div className="border-b border-border px-6 pt-6 pb-5">
          <DialogTitle className="font-heading text-xl font-semibold tracking-tight">{title}</DialogTitle>
          {description && <DialogDescription className="mt-1.5 text-sm text-muted-foreground">{description}</DialogDescription>}
        </div>
        <form className="flex min-h-0 flex-1 flex-col" onSubmit={onSubmit} noValidate>
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6">{children}</div>
          <div className="flex items-center justify-end gap-3 border-t border-border bg-background/60 px-6 py-4">{footer}</div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Campos pouco usados, escondidos até a pessoa pedir. */
export function MoreFields({ label, children, defaultOpen = false }: { label: string; children: ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen)
  return (
    <div className="border-t border-border pt-4">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-md py-1 text-sm text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        {label}
        <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', open && 'rotate-180')} />
      </button>
      {open && <div className="space-y-5 pt-4">{children}</div>}
    </div>
  )
}
