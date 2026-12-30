# Integração Mercado Pago

Gateway único. Toda a comunicação passa por `backend/apps/gateway/mercadopago/` (cliente HTTP com `X-Idempotency-Key`, timeouts, retentativa em GET e logs sem tokens).

## Qual produto foi usado
O pedido citava “Checkout Pro com o fluxo atual da Orders API”. Na documentação oficial, o **Checkout Pro** é baseado em *preferências* (redireciona o pagador ao Mercado Pago), enquanto a **Orders API** (`/v1/orders`) é a API atual do **Checkout Transparente (Checkout API)**. Foi implementado:

| Recurso | API oficial |
|---|---|
| PIX e cartão (à vista e parcelado) | `POST /v1/orders` (`type: online`, `processing_mode: automatic`) |
| Tokenização do cartão | MercadoPago.js v2 — *Card Payment Brick* (dados do cartão nunca passam pelo nosso servidor) |
| Consulta | `GET /v1/orders/{id}` |
| Cancelamento de PIX pendente | `POST /v1/orders/{id}/cancel` |
| Estorno total/parcial | `POST /v1/orders/{id}/refund` |
| Assinatura no cartão | `POST /preapproval`, `PUT /preapproval/{id}`, `GET /authorized_payments/{id}` |
| Estorno de cobrança recorrente | `POST /v1/payments/{id}/refunds` |
| Webhooks | tópicos `order`, `payment`, `subscription_preapproval`, `subscription_authorized_payment` |

Se você preferir o redirecionamento do Checkout Pro, é uma adição isolada em `apps/gateway/mercadopago/` (preferência + webhook `payment`) sem mudar o restante.

## Assinaturas
- **Cartão:** recorrência automática pela API de Assinaturas. Sem token de cartão, a assinatura nasce `pending` com o link `init_point` para o cliente autorizar.
- **PIX:** não existe débito automático PIX nesta integração. A cada ciclo é gerada uma **fatura nova** com QR Code próprio (rotina diária, com antecedência configurável).

## Credenciais e ambientes
Configure em **Painel → Mercado Pago** (ou via `.env`; o painel tem prioridade):
- Access Token, Public Key e assinatura secreta do webhook, separadas para **Sandbox** e **Produção**.
- Tokens e segredos são criptografados (Fernet, `FIELD_ENCRYPTION_KEY`) e nunca retornam pela API — só “configurado” e uma máscara.
- O sistema começa em **SANDBOX**. Produção exige token `APP_USR-` e a digitação de `HABILITAR PRODUCAO`; nunca é ativada automaticamente. Use “Voltar para sandbox” para desfazer.
- Botão **Testar** consulta `GET /v1/payment_methods` com a credencial escolhida.

## Webhook
1. Em *Suas integrações → sua aplicação → Webhooks*, cadastre a URL exibida no painel (`<BACKEND_PUBLIC_URL>/api/webhooks/mercadopago/`). Em desenvolvimento, use um túnel HTTPS (ex.: ngrok) porque o Mercado Pago não alcança `localhost`.
2. Marque os eventos **Order (Mercado Pago)**, **Pagamentos** e **Planos e assinaturas**.
3. Copie a **assinatura secreta** para o campo correspondente do painel.

Validação: cabeçalho `x-signature` (`ts=…,v1=…`), manifesto `id:<data.id em minúsculas>;request-id:<x-request-id>;ts:<ts>;`, HMAC-SHA256, comparação em tempo constante e tolerância de 10 min. Depois disso o recurso é sempre **reconsultado na API oficial**; valor e `external_reference` precisam bater com a cobrança. Eventos repetidos são ignorados por `dedupe_key`; falhas podem ser reprocessadas pelo painel.

## Como testar no sandbox
1. Crie credenciais de teste no painel do Mercado Pago e cadastre-as no painel da SKY TECH PAY.
2. Crie um serviço, um cliente e uma cobrança; abra o link.
3. Cartão: use os cartões de teste oficiais (nome do titular `APRO` para aprovar, `OTHE` para recusar). PIX: o QR de teste é gerado; a aprovação chega por webhook (ou use “Consultar no Mercado Pago” no detalhe do pagamento).
4. Teste automatizado opcional com a API real: defina `MP_SANDBOX_ACCESS_TOKEN_LIVE` e rode os testes — sem essa variável o teste é pulado.

> Os testes automatizados do repositório simulam as respostas da API. **Pagamentos reais não foram executados**; antes de ir para produção, valide o fluxo completo no sandbox com suas credenciais.

## Taxas
As taxas exibidas (receita líquida) são **estimativas** configuráveis em *Configurações*. O valor exato cobrado aparece no extrato do Mercado Pago.
