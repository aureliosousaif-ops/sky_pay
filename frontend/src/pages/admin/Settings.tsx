import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'

import { Field, PageHeader } from '@/components/common'
import { ErrorState, LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { toastError } from '@/hooks/useMutationToast'
import { api } from '@/lib/api'

type SystemSettings = {
  company_name: string
  support_email: string
  support_whatsapp: string
  instagram: string
  fee_pix_percent: string
  fee_card_percent: string
  fee_fixed_amount: string
  reminder_days_before_due: number
  default_max_installments: number
}
type PaymentMethod = { id: number; code: string; name: string; enabled: boolean; max_installments: number }

export default function Settings() {
  const queryClient = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['system-settings'], queryFn: () => api<SystemSettings>('/api/admin/settings/') })
  const methods = useQuery({ queryKey: ['payment-methods'], queryFn: () => api<PaymentMethod[]>('/api/admin/payment-methods/') })
  const form = useForm<SystemSettings>({ values: data })
  const toggle = useMutation({
    mutationFn: (m: PaymentMethod) => api(`/api/admin/payment-methods/${m.id}/`, { method: 'PATCH', body: { enabled: !m.enabled } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['payment-methods'] }),
    onError: toastError,
  })
  if (isLoading) return <LoadingRows rows={4} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />
  return (
    <>
      <PageHeader title="Configurações" />
      <div className="grid gap-6 xl:grid-cols-[1.5fr_1fr]">
        <form
          className="space-y-5 sky-card p-6"
          onSubmit={form.handleSubmit(async (v) => {
            try {
              await api('/api/admin/settings/', { method: 'PATCH', body: v })
              toast.success('Configurações salvas')
              queryClient.invalidateQueries({ queryKey: ['public-config'] })
            } catch (e) {
              toastError(e)
            }
          })}
        >
          <h2 className="font-semibold">Empresa e suporte</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome da empresa" htmlFor="st-name"><Input id="st-name" {...form.register('company_name')} /></Field>
            <Field label="E-mail de suporte" htmlFor="st-email"><Input id="st-email" type="email" {...form.register('support_email')} /></Field>
            <Field label="WhatsApp de suporte" htmlFor="st-wa"><Input id="st-wa" {...form.register('support_whatsapp')} /></Field>
            <Field label="Instagram" htmlFor="st-ig"><Input id="st-ig" {...form.register('instagram')} /></Field>
          </div>
          <h2 className="pt-2 font-semibold">Taxas estimadas do gateway</h2>
          <p className="text-xs text-muted-foreground">Usadas apenas para estimar a receita líquida. Ajuste conforme seu contrato com o Mercado Pago.</p>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="PIX (%)" htmlFor="st-fp"><Input id="st-fp" className="money" {...form.register('fee_pix_percent')} /></Field>
            <Field label="Cartão (%)" htmlFor="st-fc"><Input id="st-fc" className="money" {...form.register('fee_card_percent')} /></Field>
            <Field label="Fixa (R$)" htmlFor="st-ff"><Input id="st-ff" className="money" {...form.register('fee_fixed_amount')} /></Field>
          </div>
          <h2 className="pt-2 font-semibold">Cobranças</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lembrete (dias antes do vencimento)" htmlFor="st-rem"><Input id="st-rem" type="number" min={0} {...form.register('reminder_days_before_due', { valueAsNumber: true })} /></Field>
            <Field label="Parcelamento padrão máximo" htmlFor="st-inst"><Input id="st-inst" type="number" min={1} max={12} {...form.register('default_max_installments', { valueAsNumber: true })} /></Field>
          </div>
          <Button type="submit" disabled={form.formState.isSubmitting}>Salvar</Button>
        </form>
        <section className="space-y-3 self-start sky-card p-6">
          <h2 className="font-semibold">Meios de pagamento</h2>
          {methods.data?.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
              <div>
                <p className="font-medium">{m.name}</p>
                <p className="text-xs text-muted-foreground">{m.enabled ? 'Disponível no checkout' : 'Desativado'}</p>
              </div>
              <Switch checked={m.enabled} onCheckedChange={() => toggle.mutate(m)} aria-label={`Ativar ${m.name}`} />
            </div>
          ))}
          <p className="pt-2 text-xs text-muted-foreground">Notificações por e-mail ativas. WhatsApp: módulo futuro.</p>
        </section>
      </div>
    </>
  )
}
