# Banco de dados

- **Desenvolvimento:** SQLite padrão do Django (`backend/db.sqlite3`).
- **Produção:** MySQL 8 (`DB_ENGINE=mysql`, utf8mb4). Mesmas migrations.
- Dinheiro sempre em `DecimalField(max_digits=12, decimal_places=2)`; `float` é rejeitado em `apps.core.money.to_money`. JSON do Mercado Pago é lido com `parse_float=Decimal`.

## Modelos

| Modelo | Tabela/app | Observações |
|---|---|---|
| User, Role | accounts | Login por e-mail; papéis `admin`, `finance`, `support`, `customer` com lista de permissões |
| Customer | billing | Vinculado opcionalmente a um User (área do cliente) |
| Service | billing | Tipo `one_time`, `monthly`, `subscription`; frequência; parcelas ≤ 12; exclusão bloqueada se houver histórico |
| Contract | billing | Cliente × serviço contratado |
| Invoice | billing | `public_token` aleatório, `number` STP-000001, total calculado no servidor, `CHECK discount <= amount` |
| Payment | billing | `idempotency_key` única, `gateway_order_id` única, histórico em `PaymentStatusHistory` |
| PaymentMethod | billing | PIX e cartão (ativar/desativar) |
| Subscription, SubscriptionInvoice | billing | Ciclos únicos por assinatura (`subscription + cycle_number`) |
| Refund | billing | Chave de idempotência própria |
| FinancialTransaction | billing | Razão: `entry_key` única (`payment:<id>`, `fee:<id>`, `refund:<id>`) impede lançamento duplicado |
| CancellationRequest, Notification | billing | Solicitações do cliente; envio de e-mails com status |
| WebhookEvent | gateway | `dedupe_key` única, payload, assinatura válida, tentativas, erro |
| SystemSettings | core | Singleton (pk=1); credenciais MP criptografadas (Fernet) |
| AuditLog | core | Imutável; ator, ação, entidade, mudanças sem segredos, IP |

Índices nas colunas de status, datas, vencimento, referências externas e chaves de busca.

## Integridade
- Registros com histórico financeiro usam `on_delete=PROTECT`; a API responde 409.
- Valor de cobrança não pode ser alterado depois de haver pagamento.
- Transições de status de pagamento nunca regridem (ex.: `approved` não volta a `pending`).

## Migrations
```powershell
cd backend; .\.venv\Scripts\python manage.py migrate
```
Migrations de dados semeiam papéis e meios de pagamento.
