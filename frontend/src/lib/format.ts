const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

/** Valores chegam da API como string decimal ("1234.50"); a formatação não faz aritmética. */
export function formatMoney(value: string | number | null | undefined) {
  if (value === null || value === undefined || value === '') return '—'
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? brl.format(n) : '—'
}

export function formatDate(value?: string | null) {
  if (!value) return '—'
  const [y, m, d] = value.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export function formatDateTime(value?: string | null) {
  if (!value) return '—'
  return new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

export function todayISO(offsetDays = 0) {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const METHOD_LABEL: Record<string, string> = { pix: 'PIX', credit_card: 'Cartão de crédito' }

export const BILLING_TYPE_LABEL: Record<string, string> = {
  one_time: 'Pagamento único',
  monthly: 'Mensalidade',
  subscription: 'Assinatura recorrente',
}

type Tone = 'success' | 'warning' | 'danger' | 'neutral' | 'info'

export const STATUS: Record<string, { label: string; tone: Tone }> = {
  pending: { label: 'Pendente', tone: 'warning' },
  paid: { label: 'Paga', tone: 'success' },
  overdue: { label: 'Vencida', tone: 'danger' },
  cancelled: { label: 'Cancelada', tone: 'neutral' },
  refunded: { label: 'Estornada', tone: 'neutral' },
  partially_refunded: { label: 'Estorno parcial', tone: 'info' },
  created: { label: 'Criado', tone: 'neutral' },
  in_process: { label: 'Em análise', tone: 'info' },
  approved: { label: 'Aprovado', tone: 'success' },
  rejected: { label: 'Recusado', tone: 'danger' },
  expired: { label: 'Expirado', tone: 'neutral' },
  error: { label: 'Erro', tone: 'danger' },
  active: { label: 'Ativo', tone: 'success' },
  inactive: { label: 'Inativo', tone: 'neutral' },
  paused: { label: 'Pausada', tone: 'warning' },
  finished: { label: 'Encerrado', tone: 'neutral' },
  scheduled: { label: 'Agendada', tone: 'info' },
  failed: { label: 'Falhou', tone: 'danger' },
  open: { label: 'Em análise', tone: 'warning' },
  answered: { label: 'Respondido', tone: 'success' },
  closed: { label: 'Fechado', tone: 'neutral' },
  processed: { label: 'Processado', tone: 'success' },
  received: { label: 'Recebido', tone: 'info' },
  ignored: { label: 'Ignorado', tone: 'neutral' },
  invalid_signature: { label: 'Assinatura inválida', tone: 'danger' },
  sent: { label: 'Enviada', tone: 'success' },
  skipped: { label: 'Ignorada', tone: 'neutral' },
}

export function onlyDigits(v: string) {
  return v.replace(/\D/g, '')
}
