import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, CreditCard, ExternalLink, Loader2, QrCode, ShieldCheck } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useParams } from 'react-router'
import { z } from 'zod'

import { CopyButton, Field, Money, StatusBadge } from '@/components/common'
import { ErrorState, FullPageLoader } from '@/components/states'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, ApiError } from '@/lib/api'
import { formatDate, onlyDigits } from '@/lib/format'
import { mountCardBrick, type CardFormData } from '@/lib/mercadopago'
import { usePublicConfig } from '@/lib/queries'
import type { PublicInvoice, PublicPayment } from '@/lib/types'

function newIdempotencyKey() {
  return crypto.randomUUID()
}

export default function Checkout() {
  const { token = '' } = useParams()
  const { data: invoice, isLoading, error, refetch } = useQuery({
    queryKey: ['public-invoice', token],
    queryFn: () => api<PublicInvoice>(`/api/public/invoices/${token}/`, { auth: false }),
    retry: (count, err) => !(err instanceof ApiError && err.status === 404) && count < 2,
  })

  if (isLoading) return <FullPageLoader />
  if (error)
    return (
      <div className="mx-auto max-w-lg px-4 py-16">
        <ErrorState
          message={error instanceof ApiError && error.status === 404 ? 'Link de pagamento inválido ou inexistente.' : 'Não foi possível carregar a cobrança.'}
          onRetry={() => refetch()}
        />
      </div>
    )
  if (!invoice) return null

  return (
    <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 lg:grid-cols-[1fr_1.1fr] lg:py-16">
      <InvoiceSummary invoice={invoice} />
      <div>
        {invoice.status === 'paid' ? (
          <PaidNotice invoice={invoice} />
        ) : !invoice.is_payable ? (
          <div className="sky-card p-8">
            <h2 className="text-xl font-semibold">Cobrança indisponível</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Esta cobrança está com status <strong>{invoice.status_display.toLowerCase()}</strong> e não pode ser paga. Fale com o suporte se
              tiver dúvidas.
            </p>
            <Button asChild variant="outline" className="mt-6">
              <Link to="/suporte">Falar com o suporte</Link>
            </Button>
          </div>
        ) : (
          <PaymentPanel invoice={invoice} token={token} />
        )}
      </div>
    </div>
  )
}

function InvoiceSummary({ invoice }: { invoice: PublicInvoice }) {
  const hasDiscount = Number(invoice.discount) > 0
  return (
    <section aria-labelledby="resumo">
      <p className="money text-sm text-gold">{invoice.number}</p>
      <h1 id="resumo" className="mt-2 text-3xl font-semibold">
        Olá, {invoice.customer_first_name}
      </h1>
      <p className="mt-2 text-muted-foreground">{invoice.description}</p>
      <div className="mt-8 sky-card p-6">
        <dl className="space-y-3 text-sm">
          {invoice.service_name && (
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Serviço</dt>
              <dd className="text-right">{invoice.service_name}</dd>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Vencimento</dt>
            <dd>{formatDate(invoice.due_date)}</dd>
          </div>
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">Status</dt>
            <dd>
              <StatusBadge status={invoice.status} />
            </dd>
          </div>
          {hasDiscount && (
            <>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Valor</dt>
                <dd><Money value={invoice.amount} /></dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Desconto</dt>
                <dd className="text-success">− <Money value={invoice.discount} /></dd>
              </div>
            </>
          )}
        </dl>
        <div className="mt-6 border-t border-border pt-6">
          <p className="text-sm text-muted-foreground">Total a pagar</p>
          <p className="money mt-1 text-4xl font-semibold sm:text-5xl">
            <Money value={invoice.total} />
          </p>
          {invoice.allow_card && invoice.max_installments > 1 && (
            <p className="mt-2 text-sm text-muted-foreground">No cartão em até {invoice.max_installments}x</p>
          )}
        </div>
        {invoice.payment_conditions && (
          <p className="mt-6 rounded-lg bg-muted/60 p-3 text-sm text-muted-foreground">{invoice.payment_conditions}</p>
        )}
      </div>
      <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
        <ShieldCheck className="size-4 text-gold" /> Pagamento processado pelo Mercado Pago. O valor é definido pela SKY TECH e não pode ser
        alterado.
      </p>
    </section>
  )
}

function PaidNotice({ invoice }: { invoice: PublicInvoice }) {
  return (
    <div className="rounded-2xl border border-success/30 bg-success/5 p-8">
      <CheckCircle2 className="size-8 text-success" />
      <h2 className="mt-4 text-2xl font-semibold">Cobrança paga</h2>
      <p className="mt-2 text-sm text-muted-foreground">Pagamento confirmado em {formatDate(invoice.paid_at)}. Obrigado!</p>
    </div>
  )
}

const payerSchema = z.object({
  email: z.email('E-mail inválido'),
  first_name: z.string().trim().max(60).optional(),
  document: z
    .string()
    .optional()
    .refine((v) => !v || [11, 14].includes(onlyDigits(v).length), 'CPF (11) ou CNPJ (14) dígitos'),
})
type PayerForm = z.infer<typeof payerSchema>

function PaymentPanel({ invoice, token }: { invoice: PublicInvoice; token: string }) {
  const defaultTab = invoice.allow_pix ? 'pix' : 'card'
  return (
    <section aria-label="Pagamento" className="sky-card p-5 sm:p-7">
      <h2 className="text-xl font-semibold">Como você quer pagar?</h2>
      <Tabs defaultValue={defaultTab} className="mt-5">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="pix" disabled={!invoice.allow_pix}>
            <QrCode /> PIX
          </TabsTrigger>
          <TabsTrigger value="card" disabled={!invoice.allow_card}>
            <CreditCard /> Cartão
          </TabsTrigger>
        </TabsList>
        <TabsContent value="pix" className="mt-6">
          <PixPayment invoice={invoice} token={token} />
        </TabsContent>
        <TabsContent value="card" className="mt-6">
          <CardPayment invoice={invoice} token={token} />
        </TabsContent>
      </Tabs>
    </section>
  )
}

function usePaymentPolling(token: string, payment: PublicPayment | null) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { data } = useQuery({
    queryKey: ['payment-status', token, payment?.id],
    queryFn: () =>
      api<{ payment: PublicPayment; invoice_status: string }>(`/api/public/invoices/${token}/payments/${payment!.id}/?refresh=1`, {
        auth: false,
      }),
    enabled: !!payment && ['pending', 'in_process'].includes(payment.status),
    refetchInterval: 6000,
  })
  useEffect(() => {
    if (!data) return
    if (data.payment.status === 'approved' || data.invoice_status === 'paid') {
      queryClient.invalidateQueries({ queryKey: ['public-invoice', token] })
      navigate(`/pagamento/aprovado?t=${token}`)
    } else if (['rejected', 'cancelled', 'expired'].includes(data.payment.status)) {
      navigate(`/pagamento/recusado?t=${token}`)
    }
  }, [data, navigate, queryClient, token])
  return data?.payment ?? payment
}

function PixPayment({ invoice, token }: { invoice: PublicInvoice; token: string }) {
  const [payment, setPayment] = useState<PublicPayment | null>(invoice.open_payment?.method === 'pix' ? invoice.open_payment : null)
  const [error, setError] = useState('')
  const idemKey = useRef(newIdempotencyKey())
  const current = usePaymentPolling(token, payment)
  const { register, handleSubmit, formState } = useForm<PayerForm>({ resolver: zodResolver(payerSchema) })

  const onSubmit = async (values: PayerForm) => {
    setError('')
    try {
      const doc = values.document ? onlyDigits(values.document) : undefined
      const res = await api<PublicPayment>(`/api/public/invoices/${token}/pay/`, {
        method: 'POST',
        auth: false,
        body: {
          method: 'pix',
          idempotency_key: idemKey.current,
          payer: { email: values.email, first_name: values.first_name || undefined, ...(doc ? { identification_number: doc } : {}) },
        },
      })
      setPayment(res)
    } catch (e) {
      idemKey.current = newIdempotencyKey()
      setError(e instanceof ApiError ? e.message : 'Não foi possível gerar o PIX.')
    }
  }

  if (current && current.pix_qr_code) {
    return (
      <div className="space-y-5 text-center">
        {current.pix_qr_code_base64 ? (
          <img
            src={`data:image/png;base64,${current.pix_qr_code_base64}`}
            alt="QR Code PIX para pagamento"
            className="mx-auto size-56 rounded-xl bg-white p-3"
          />
        ) : null}
        <div>
          <p className="text-sm font-medium">PIX copia e cola</p>
          <textarea
            readOnly
            value={current.pix_qr_code}
            aria-label="Código PIX copia e cola"
            className="font-mono mt-2 h-24 w-full resize-none rounded-lg border border-input bg-input/30 p-3 text-xs break-all"
            onFocus={(e) => e.currentTarget.select()}
          />
          <CopyButton value={current.pix_qr_code} label="Copiar código PIX" className="mt-2 w-full" />
        </div>
        <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground" role="status" aria-live="polite">
          <Loader2 className="size-4 animate-spin" /> Aguardando confirmação do pagamento…
        </p>
        {current.ticket_url && (
          <a href={current.ticket_url} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-sm text-gold hover:underline">
            Ver instruções no Mercado Pago <ExternalLink className="size-3" />
          </a>
        )}
      </div>
    )
  }

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Field label="Seu e-mail" error={formState.errors.email?.message} htmlFor="pix-email">
        <Input id="pix-email" type="email" autoComplete="email" {...register('email')} aria-invalid={!!formState.errors.email} />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nome (opcional)" htmlFor="pix-name">
          <Input id="pix-name" autoComplete="given-name" {...register('first_name')} />
        </Field>
        <Field label="CPF/CNPJ (opcional)" error={formState.errors.document?.message} htmlFor="pix-doc">
          <Input id="pix-doc" inputMode="numeric" {...register('document')} aria-invalid={!!formState.errors.document} />
        </Field>
      </div>
      {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
      <Button type="submit" size="lg" className="w-full" disabled={formState.isSubmitting}>
        {formState.isSubmitting ? <Loader2 className="animate-spin" /> : <QrCode />} Gerar PIX de <Money value={invoice.total} />
      </Button>
    </form>
  )
}

function CardPayment({ invoice, token }: { invoice: PublicInvoice; token: string }) {
  const { data: config } = usePublicConfig()
  const navigate = useNavigate()
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [payment, setPayment] = useState<PublicPayment | null>(invoice.open_payment?.method === 'credit_card' ? invoice.open_payment : null)
  const containerId = useMemo(() => `card-brick-${token.slice(0, 8)}`, [token])
  const current = usePaymentPolling(token, payment)

  useEffect(() => {
    if (!config?.mp_public_key || payment) return
    let controller: { unmount: () => void } | null = null
    let cancelled = false
    mountCardBrick({
      publicKey: config.mp_public_key,
      containerId,
      amount: Number(invoice.total),
      maxInstallments: invoice.max_installments,
      onReady: () => setReady(true),
      onError: () => setError('Verifique os dados do cartão.'),
      onSubmit: async (data: CardFormData) => {
        setError('')
        try {
          const res = await api<PublicPayment>(`/api/public/invoices/${token}/pay/`, {
            method: 'POST',
            auth: false,
            body: {
              method: 'credit_card',
              idempotency_key: newIdempotencyKey(),
              card: { token: data.token, payment_method_id: data.payment_method_id, installments: data.installments },
              payer: {
                email: data.payer.email,
                ...(data.payer.identification?.number
                  ? { identification_type: data.payer.identification.type, identification_number: onlyDigits(data.payer.identification.number) }
                  : {}),
              },
            },
          })
          if (res.status === 'approved') navigate(`/pagamento/aprovado?t=${token}`)
          else if (res.status === 'rejected') navigate(`/pagamento/recusado?t=${token}`)
          else setPayment(res)
        } catch (e) {
          const message = e instanceof ApiError ? e.message : 'Não foi possível processar o pagamento.'
          if (e instanceof ApiError && e.code === 'payment_rejected') navigate(`/pagamento/recusado?t=${token}`)
          setError(message)
          throw e
        }
      },
    })
      .then((c) => {
        if (cancelled) c.unmount()
        else controller = c
      })
      .catch(() => setError('Não foi possível carregar o formulário seguro do Mercado Pago.'))
    return () => {
      cancelled = true
      controller?.unmount()
    }
  }, [config?.mp_public_key, containerId, invoice.max_installments, invoice.total, navigate, payment, token])

  if (current && ['pending', 'in_process'].includes(current.status)) {
    return (
      <div className="space-y-3 text-center" role="status" aria-live="polite">
        <Loader2 className="mx-auto size-8 animate-spin text-gold" />
        <p className="font-medium">Pagamento em análise</p>
        <p className="text-sm text-muted-foreground">Assim que o Mercado Pago confirmar, você será avisado por e-mail.</p>
        <Button asChild variant="outline">
          <Link to={`/pagamento/pendente?t=${token}`}>Ver situação</Link>
        </Button>
      </div>
    )
  }

  if (config && !config.mp_public_key) {
    return <p className="text-sm text-muted-foreground">Pagamento com cartão temporariamente indisponível. Use o PIX ou fale com o suporte.</p>
  }

  return (
    <div>
      {!ready && !error && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
          <Loader2 className="size-4 animate-spin" /> Carregando formulário seguro…
        </p>
      )}
      <div id={containerId} />
      {error && <p className="mt-3 text-sm text-destructive" role="alert">{error}</p>}
    </div>
  )
}
