export type Me = {
  id: number
  email: string
  full_name: string
  role: string | null
  permissions: string[]
  is_panel_user: boolean
  is_customer: boolean
}

export type Customer = {
  id: number
  name: string
  email: string
  document: string
  phone: string
  zip_code: string
  address: string
  city: string
  state: string
  notes: string
  is_active: boolean
  has_account: boolean
  created_at: string
}

export type Service = {
  id: number
  name: string
  description: string
  image: string | null
  category: string
  price: string
  billing_type: 'one_time' | 'monthly' | 'subscription'
  billing_type_display: string
  frequency: number
  frequency_type: 'days' | 'months'
  max_installments: number
  status: 'active' | 'inactive'
  commercial_terms: string
  created_at: string
}

export type Payment = {
  id: number
  invoice: number
  invoice_number: string
  customer_name: string
  environment: string
  gateway_order_id: string | null
  gateway_payment_id: string
  method: string
  status: string
  status_display: string
  status_detail: string
  amount: string
  paid_amount: string
  refunded_amount: string
  refundable_amount: string
  fee_amount: string
  net_amount: string
  installments: number
  card_brand: string
  approved_at: string | null
  created_at: string
  last_synced_at: string | null
  history?: { from_status: string; to_status: string; status_detail: string; source: string; created_at: string }[]
}

export type Invoice = {
  id: number
  number: string
  customer: number
  customer_name: string
  service: number | null
  service_name: string | null
  contract: number | null
  subscription: number | null
  description: string
  amount: string
  discount: string
  total: string
  due_date: string
  payment_conditions: string
  max_installments: number
  allow_pix: boolean
  allow_card: boolean
  notes: string
  status: string
  status_display: string
  paid_at: string | null
  public_url: string
  created_at: string
  payments?: Payment[]
  public_token?: string | null
}

export type PublicPayment = {
  id: number
  method: string
  status: string
  status_detail: string
  amount: string
  installments: number
  pix_qr_code: string
  pix_qr_code_base64: string
  ticket_url: string
  created_at: string
  approved_at: string | null
}

export type PublicInvoice = {
  number: string
  customer_first_name: string
  service_name: string | null
  description: string
  amount: string
  discount: string
  total: string
  due_date: string
  payment_conditions: string
  max_installments: number
  allow_pix: boolean
  allow_card: boolean
  status: string
  status_display: string
  is_payable: boolean
  paid_at: string | null
  open_payment: PublicPayment | null
}

export type SubscriptionCycle = {
  id: number
  cycle_number: number
  period_start: string
  period_end: string
  amount: string
  status: string
  attempts: number
  last_attempt_at: string | null
  paid_at: string | null
  invoice: number | null
  invoice_number: string | null
  invoice_token: string | null
}

export type Subscription = {
  id: number
  customer: number
  customer_name: string
  service: number
  service_name: string
  amount: string
  frequency: number
  frequency_type: string
  method: 'credit_card' | 'pix'
  status: string
  status_display: string
  start_date: string
  next_billing_date: string | null
  gateway_preapproval_id: string
  gateway_init_point: string
  cancelled_at: string | null
  cancel_reason: string
  created_at: string
  cycles?: SubscriptionCycle[]
}

export type Contract = {
  id: number
  customer: number
  customer_name: string
  service: number
  service_name: string
  price: string
  status: string
  start_date: string
  end_date: string | null
  notes: string
}

export type Refund = {
  id: number
  payment: number
  invoice_number: string
  amount: string
  reason: string
  status: string
  gateway_refund_id: string
  error_message: string
  requested_by_email: string | null
  created_at: string
}

export type CancellationRequest = {
  id: number
  customer: number
  customer_name: string
  subscription: number | null
  subscription_service: string | null
  contract: number | null
  reason: string
  status: string
  response: string
  handled_at: string | null
  created_at: string
}

export type PublicConfig = {
  company_name: string
  support_email: string
  support_whatsapp: string
  instagram: string
  mp_public_key: string
  environment: 'sandbox' | 'production'
}

export type Report = { title: string; columns: string[]; rows: (string | number)[][]; start: string; end: string; slug: string }
