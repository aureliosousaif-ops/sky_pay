# Arquitetura

```
Navegador ──► Frontend React (Vite) ──/api──► Django REST Framework ──► Serviços de domínio ──► Banco (SQLite dev / MySQL prod)
                    │                                                          │
                    └── MercadoPago.js (Card Payment Brick: tokeniza cartão)    └──► Camada gateway/mercadopago ──► API Mercado Pago
Mercado Pago ──webhook──► /api/webhooks/mercadopago/ ──► WebhookEvent ──► (Celery opcional) ──► consulta API oficial ──► serviços
```

## Backend (`backend/`)

| App | Responsabilidade |
|---|---|
| `apps.core` | Configurações do sistema (singleton), criptografia de segredos, dinheiro (`Decimal`), auditoria, logs JSON com redação de segredos, tratamento de erros |
| `apps.accounts` | Usuário por e-mail, papéis (RBAC), JWT com refresh em cookie httpOnly, cadastro e recuperação de senha |
| `apps.billing` | Clientes, serviços, contratos, cobranças, pagamentos, assinaturas, estornos, razão financeiro, notificações, recibos |
| `apps.gateway` | Cliente HTTP Mercado Pago, Orders, Subscriptions, Payments, assinatura de webhook, eventos |
| `apps.reports` | Relatórios e exportação CSV/PDF |

**Regra central:** views só validam entrada e chamam serviços. Regras financeiras ficam em `apps/billing/services/*` e chamadas ao gateway em `apps/gateway/mercadopago/*`.

### Fluxo de pagamento (checkout público)
1. Cliente abre `/pagar/<token>` (token aleatório de 256 bits). O frontend nunca envia valor — só método, dados do pagador, token do cartão e parcelas.
2. `start_payment` trava a cobrança (`select_for_update`), valida status, método e parcelas, cria `Payment` com chave de idempotência e chama `POST /v1/orders` com `X-Idempotency-Key`.
3. Resposta do Mercado Pago passa por `apply_order`, que confere `external_reference` e `total_amount` antes de mudar status.
4. Aprovação só é aceita a partir da API oficial (resposta da criação, consulta ou webhook). As páginas `/pagamento/aprovado|pendente|recusado` apenas exibem o status do servidor.
5. Confirmação: cobrança paga, lançamentos no razão (`FinancialTransaction` com `entry_key` única), notificação única por evento.

### Fluxo de webhook
`receive_webhook` → valida `x-signature` (HMAC-SHA256, tolerância de tempo) → deduplica por `dedupe_key` → registra `WebhookEvent` → processa (inline ou Celery) → **consulta o recurso na API oficial** → aplica com as mesmas regras de conferência. Eventos com assinatura inválida são guardados e respondem 401.

### Rotinas diárias
`run_daily_billing_jobs` (Celery beat às 07:00 ou `python manage.py run_billing_jobs` no cron): marca vencidas, gera faturas PIX de assinaturas e envia lembretes.

## Frontend (`frontend/`)
- `src/pages/public` — site público e checkout; `src/pages/customer` — área do cliente; `src/pages/admin` — painel.
- `src/lib/api.ts` — token de acesso só em memória, refresh automático via cookie httpOnly.
- `src/auth` — contexto de sessão e guardas de rota por papel/permissão (o backend sempre revalida).
- TanStack Query para dados, React Hook Form + Zod para formulários, rotas com carregamento sob demanda.
