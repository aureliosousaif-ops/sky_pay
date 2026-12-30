# Deploy na Cube Hosting (plano Block)

Projeto único: o Django serve a API **e** o site React compilado. MySQL fica **fora da Cube**.
Arquivo pronto: `dist/sky-tech-pay-cube.zip` (gere de novo com `python scripts/build_cube_zip.py`).

> Nada disto é feito automaticamente. Pagamentos reais só depois de testar no sandbox.

## 1. MySQL externo
Crie um MySQL 8 gerenciado (ex.: Aiven ou TiDB Cloud, que têm plano gratuito — confira os limites atuais).
Anote host, porta, usuário, senha e nome do banco. Se o provedor fornecer um **CA certificate** (Aiven fornece),
guarde-o: vai em `DB_SSL_CA_PEM` numa linha só (PEM com `\n` ou em base64).

## 2. E-mail
A Cube bloqueia SMTP (portas 25/465/587). Crie uma conta no [Resend](https://resend.com), verifique o domínio
do remetente e gere uma API key (`RESEND_API_KEY`). Sem ela, cadastros e cobranças funcionam, mas e-mails não saem.

## 3. Projeto na Cube
1. **Novo projeto → Site → Python 3.12**, 512 MB.
2. Antes do primeiro envio, em **Variáveis de ambiente → Importar .env**, importe o arquivo
   `deploy/cube/.env.cube.example` preenchido (gere `DJANGO_SECRET_KEY` e `FIELD_ENCRYPTION_KEY` com os comandos do arquivo).
   Guarde a `FIELD_ENCRYPTION_KEY` em local seguro: sem ela as credenciais do Mercado Pago salvas ficam ilegíveis.
3. Envie `dist/sky-tech-pay-cube.zip`. O `cube.json` do pacote já define instalação (`requirements-cube.txt`),
   porta (`$PORT`) e o comando de início: migrations → arquivos estáticos → rotina diária → gunicorn.
4. Endereço: `https://skytechpay.cubehost.dev` (troque em **Configurações › Rede** se o nome estiver ocupado,
   e ajuste `DJANGO_ALLOWED_HOSTS`, `FRONTEND_URL`, `BACKEND_PUBLIC_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS`).

## 4. Primeiro administrador
No **Terminal** do projeto:
```
DJANGO_SETTINGS_MODULE=config.settings.cube python manage.py createsuperuser
```

## 5. Mercado Pago
Entre em `/entrar` → **Painel → Mercado Pago**, cadastre as credenciais de **teste**, copie a URL do webhook
(`https://<seu-endereço>/api/webhooks/mercadopago/`) para o painel do Mercado Pago e teste PIX, cartão, recusa e estorno.
Só depois cadastre as credenciais de produção e digite `HABILITAR PRODUCAO`.

## Domínio próprio
**Domínios** na Cube: CNAME do subdomínio (ex.: `pay.seudominio.com.br`) para `domains.cubehost.dev` + TXT de verificação.
Domínio raiz não é suportado direto: use um subdomínio. Depois atualize as variáveis de URL/host.

## Observações
- **Novo .zip substitui a pasta do projeto.** Imagens enviadas para serviços (pasta `media/`) somem a cada envio —
  baixe a pasta antes pelo **Arquivos** ou evite imagens até migrarmos para o Blob da Cube.
- A rotina diária (vencidas, faturas PIX de assinaturas, lembretes) roda ao iniciar e todo dia às 07:00, no mesmo projeto.
- A Cube não documenta saída para MySQL externo na porta 3306; se a conexão falhar, veja os logs e confirme com o suporte.
- HTTPS é feito pela Cube; `SECURE_SSL_REDIRECT` fica desligado por padrão para não conflitar com o proxy.
