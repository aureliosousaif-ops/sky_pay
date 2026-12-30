import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, PlugZap, RotateCcw, ShieldAlert } from 'lucide-react'
import { useState } from 'react'
import { toast } from 'sonner'

import { CopyButton, Field, PageHeader, Pagination, StatusBadge } from '@/components/common'
import { DataTable } from '@/components/DataTable'
import { ErrorState, LoadingRows } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { toastError } from '@/hooks/useMutationToast'
import { api, qs, type Paginated } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { StatusFilter } from '@/pages/customer/CustomerPages'

type MPSettings = {
  mp_environment: 'sandbox' | 'production'
  mp_production_enabled: boolean
  mp_sandbox_public_key: string
  mp_production_public_key: string
  active_environment: string
  webhook_url: string
} & Record<string, string | boolean>

type WebhookEvent = { id: number; topic: string; action: string; resource_id: string; signature_valid: boolean; status: string; attempts: number; error: string; received_at: string }

const ENVS = [
  { key: 'sandbox', label: 'Sandbox (testes)' },
  { key: 'production', label: 'Produção' },
] as const

export default function Integration() {
  const queryClient = useQueryClient()
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['mp-settings'], queryFn: () => api<MPSettings>('/api/admin/integration/mercadopago/') })
  const [form, setForm] = useState<Record<string, string>>({})
  const [confirm, setConfirm] = useState('')
  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => api('/api/admin/integration/mercadopago/', { method: 'PATCH', body }),
    onSuccess: () => {
      toast.success('Configuração salva')
      setForm({})
      setConfirm('')
      queryClient.invalidateQueries({ queryKey: ['mp-settings'] })
      queryClient.invalidateQueries({ queryKey: ['public-config'] })
    },
    onError: toastError,
  })
  const test = useMutation({
    mutationFn: (environment: string) => api<{ ok: boolean; detail?: string; payment_methods?: string[] }>('/api/admin/integration/mercadopago/test/', { method: 'POST', body: { environment } }),
    onSuccess: (r) => (r.ok ? toast.success(`Conexão OK: ${r.payment_methods?.slice(0, 6).join(', ')}`) : toast.error(`Falha: ${r.detail}`)),
    onError: toastError,
  })
  if (isLoading) return <LoadingRows rows={4} />
  if (error || !data) return <ErrorState onRetry={() => refetch()} />
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }))
  return (
    <>
      <PageHeader title="Integração Mercado Pago" description="Credenciais criptografadas no servidor. Tokens nunca são exibidos após salvos." />
      <div className={`mb-6 flex items-start gap-3 rounded-xl border p-4 text-sm ${data.active_environment === 'production' ? 'border-success/30 bg-success/5' : 'border-warning/30 bg-warning/5'}`}>
        {data.active_environment === 'production' ? <CheckCircle2 className="size-5 text-success" /> : <ShieldAlert className="size-5 text-warning" />}
        <div>
          <p className="font-medium">Ambiente ativo: {data.active_environment === 'production' ? 'PRODUÇÃO' : 'SANDBOX'}</p>
          <p className="text-muted-foreground">Produção só é usada quando habilitada explicitamente abaixo. Pagamentos reais exigem credenciais de produção válidas.</p>
        </div>
      </div>
      <div className="grid gap-6 xl:grid-cols-2">
        {ENVS.map((env) => {
          const prefix = `mp_${env.key}`
          return (
            <section key={env.key} className="space-y-4 sky-card p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{env.label}</h2>
                <Button size="sm" variant="outline" disabled={test.isPending} onClick={() => test.mutate(env.key)}><PlugZap /> Testar</Button>
              </div>
              <Field label="Public Key" htmlFor={`${prefix}-pk`}>
                <Input id={`${prefix}-pk`} className="font-mono text-xs" defaultValue={data[`${prefix}_public_key`] as string} onChange={(e) => set(`${prefix}_public_key`, e.target.value)} />
              </Field>
              <Field label="Access Token" htmlFor={`${prefix}-at`} hint={data[`${prefix}_access_token_configured`] ? `Configurado: ${data[`${prefix}_access_token_masked`]}` : 'Não configurado'}>
                <Input id={`${prefix}-at`} type="password" autoComplete="off" placeholder="Cole para substituir" value={form[`${prefix}_access_token`] ?? ''} onChange={(e) => set(`${prefix}_access_token`, e.target.value)} />
              </Field>
              <Field label="Assinatura secreta do Webhook" htmlFor={`${prefix}-ws`} hint={data[`${prefix}_webhook_secret_configured`] ? `Configurado: ${data[`${prefix}_webhook_secret_masked`]}` : 'Não configurado'}>
                <Input id={`${prefix}-ws`} type="password" autoComplete="off" placeholder="Cole para substituir" value={form[`${prefix}_webhook_secret`] ?? ''} onChange={(e) => set(`${prefix}_webhook_secret`, e.target.value)} />
              </Field>
            </section>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button disabled={!Object.keys(form).length || save.isPending} onClick={() => save.mutate(form)}>Salvar credenciais</Button>
      </div>

      <section className="mt-8 space-y-3 sky-card p-5">
        <h2 className="font-semibold">Webhook</h2>
        <p className="text-sm text-muted-foreground">Cadastre esta URL em Suas integrações → Webhooks, com os tópicos Orders, Pagamentos e Planos e assinaturas.</p>
        <div className="flex flex-wrap items-center gap-2">
          <code className="font-mono rounded bg-muted px-2 py-1.5 text-xs break-all">{data.webhook_url}</code>
          <CopyButton value={data.webhook_url} />
        </div>
      </section>

      <section className="mt-8 space-y-3 rounded-xl border border-destructive/30 bg-card p-5">
        <h2 className="font-semibold">Ambiente de produção</h2>
        {data.mp_production_enabled ? (
          <Button variant="outline" onClick={() => save.mutate({ mp_production_enabled: false, mp_environment: 'sandbox' })}><RotateCcw /> Voltar para sandbox</Button>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Para habilitar cobranças reais digite <strong>HABILITAR PRODUCAO</strong>. Faça isso apenas após testar no sandbox.</p>
            <div className="flex flex-wrap gap-2">
              <Input className="max-w-xs" value={confirm} onChange={(e) => setConfirm(e.target.value)} aria-label="Confirmação de produção" />
              <Button
                variant="destructive"
                disabled={confirm !== 'HABILITAR PRODUCAO' || !data.mp_production_access_token_configured || save.isPending}
                onClick={() => save.mutate({ mp_production_enabled: true, mp_environment: 'production', confirm_production: confirm })}
              >
                Habilitar produção
              </Button>
            </div>
            {!data.mp_production_access_token_configured && <p className="text-xs text-muted-foreground">Configure o Access Token de produção primeiro.</p>}
          </>
        )}
      </section>

      <WebhookEvents />
    </>
  )
}

function WebhookEvents() {
  const queryClient = useQueryClient()
  const [page, setPage] = useState(1)
  const [status, setStatus] = useState('')
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['webhook-events', page, status],
    queryFn: () => api<Paginated<WebhookEvent>>(`/api/admin/webhook-events/${qs({ page, status })}`),
  })
  return (
    <section className="mt-10">
      <h2 className="mb-3 text-lg font-semibold">Histórico de eventos (webhooks)</h2>
      <StatusFilter value={status} onChange={(v) => { setStatus(v); setPage(1) }} options={['', 'processed', 'failed', 'ignored', 'invalid_signature']} />
      <DataTable
        loading={isLoading}
        error={error}
        onRetry={() => refetch()}
        rows={data?.results}
        empty="Nenhuma notificação recebida."
        columns={[
          { key: 'r', header: 'Recebido', cell: (e) => formatDateTime(e.received_at) },
          { key: 't', header: 'Tópico', cell: (e) => `${e.topic}${e.action ? ` · ${e.action}` : ''}` },
          { key: 'id', header: 'Recurso', cell: (e) => <span className="font-mono text-xs">{e.resource_id}</span> },
          { key: 's', header: 'Status', cell: (e) => <span title={e.error}><StatusBadge status={e.status} /></span> },
          {
            key: 'a',
            header: '',
            className: 'text-right',
            cell: (e) =>
              e.signature_valid && e.status === 'failed' ? (
                <Button size="sm" variant="outline" onClick={() => api(`/api/admin/webhook-events/${e.id}/reprocess/`, { method: 'POST' }).then(() => queryClient.invalidateQueries({ queryKey: ['webhook-events'] })).catch(toastError)}>
                  Reprocessar
                </Button>
              ) : null,
          },
        ]}
      />
      <Pagination page={page} count={data?.count ?? 0} onChange={setPage} />
    </section>
  )
}
