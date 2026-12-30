import { CheckCircle2, Clock, XCircle } from 'lucide-react'
import { Link, useSearchParams } from 'react-router'

import { Button } from '@/components/ui/button'

const CONTENT = {
  aprovado: {
    icon: CheckCircle2,
    tone: 'text-success',
    title: 'Pagamento aprovado',
    text: 'Recebemos a confirmação do Mercado Pago. Você receberá o comprovante por e-mail.',
  },
  pendente: {
    icon: Clock,
    tone: 'text-warning',
    title: 'Pagamento pendente',
    text: 'Seu pagamento está aguardando confirmação. A cobrança será atualizada automaticamente quando o Mercado Pago confirmar.',
  },
  recusado: {
    icon: XCircle,
    tone: 'text-destructive',
    title: 'Pagamento não aprovado',
    text: 'O pagamento foi recusado ou expirou. Nenhum valor foi cobrado. Você pode tentar novamente com outro meio.',
  },
} as const

/** Página informativa: o status real da cobrança é sempre o do backend (confirmado via Mercado Pago). */
export default function PaymentResult({ kind }: { kind: keyof typeof CONTENT }) {
  const [params] = useSearchParams()
  const token = params.get('t')
  const c = CONTENT[kind]
  const Icon = c.icon
  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center">
      <Icon className={`mx-auto size-14 ${c.tone}`} />
      <h1 className="mt-6 text-3xl font-semibold">{c.title}</h1>
      <p className="mt-3 text-muted-foreground">{c.text}</p>
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        {token && (
          <Button asChild variant={kind === 'recusado' ? 'default' : 'outline'}>
            <Link to={`/pagar/${token}`}>{kind === 'recusado' ? 'Tentar novamente' : 'Ver cobrança'}</Link>
          </Button>
        )}
        <Button asChild variant="ghost">
          <Link to="/suporte">Suporte</Link>
        </Button>
      </div>
    </div>
  )
}
