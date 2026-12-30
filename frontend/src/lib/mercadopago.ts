/** Carrega o SDK oficial MercadoPago.js v2. Dados do cartão são tokenizados pelo SDK; nunca passam pelo nosso backend. */
type BrickController = { unmount: () => void }

export type CardFormData = {
  token: string
  issuer_id?: string
  payment_method_id: string
  transaction_amount: number
  installments: number
  payer: { email: string; identification?: { type: string; number: string } }
}

type MercadoPagoInstance = {
  bricks: () => {
    create: (
      type: 'cardPayment',
      containerId: string,
      settings: {
        initialization: { amount: number; payer?: { email?: string } }
        customization?: { paymentMethods?: { maxInstallments?: number; minInstallments?: number }; visual?: { style?: { theme?: string } } }
        callbacks: { onReady?: () => void; onSubmit: (data: CardFormData) => Promise<void>; onError?: (error: unknown) => void }
      },
    ) => Promise<BrickController>
  }
}

declare global {
  interface Window {
    MercadoPago?: new (publicKey: string, options?: { locale?: string }) => MercadoPagoInstance
  }
}

let loading: Promise<void> | null = null

export function loadMercadoPago(): Promise<void> {
  if (window.MercadoPago) return Promise.resolve()
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://sdk.mercadopago.com/js/v2'
      script.async = true
      script.onload = () => resolve()
      script.onerror = () => {
        loading = null
        reject(new Error('Falha ao carregar o Mercado Pago'))
      }
      document.head.appendChild(script)
    })
  }
  return loading
}

export async function mountCardBrick(opts: {
  publicKey: string
  containerId: string
  amount: number
  maxInstallments: number
  email?: string
  onSubmit: (data: CardFormData) => Promise<void>
  onReady?: () => void
  onError?: (error: unknown) => void
}): Promise<BrickController> {
  await loadMercadoPago()
  if (!window.MercadoPago) throw new Error('SDK do Mercado Pago indisponível')
  const mp = new window.MercadoPago(opts.publicKey, { locale: 'pt-BR' })
  return mp.bricks().create('cardPayment', opts.containerId, {
    // O amount aqui só configura a exibição de parcelas; o valor cobrado é definido pelo backend.
    initialization: { amount: opts.amount, payer: { email: opts.email } },
    customization: { paymentMethods: { maxInstallments: opts.maxInstallments, minInstallments: 1 }, visual: { style: { theme: 'dark' } } },
    callbacks: { onSubmit: opts.onSubmit, onReady: opts.onReady, onError: opts.onError },
  })
}
