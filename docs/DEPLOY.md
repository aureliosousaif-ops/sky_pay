# Deploy

> Nada é publicado automaticamente. Siga estes passos quando decidir ir para produção.

## Checklist antes de produção
- [ ] Fluxo completo validado no **sandbox** com suas credenciais (PIX, cartão, parcelado, recusa, estorno, assinatura, webhook).
- [ ] `DJANGO_SECRET_KEY` e `FIELD_ENCRYPTION_KEY` gerados e guardados em cofre (perder a chave Fernet invalida credenciais salvas).
- [ ] `DJANGO_ALLOWED_HOSTS`, `FRONTEND_URL`, `BACKEND_PUBLIC_URL`, `CORS_ALLOWED_ORIGINS`, `CSRF_TRUSTED_ORIGINS` com seus domínios HTTPS.
- [ ] MySQL 8 com backup automático; SMTP configurado.
- [ ] Webhook de produção cadastrado no Mercado Pago apontando para `https://<api>/api/webhooks/mercadopago/`.
- [ ] Rotina diária ativa (Celery beat ou cron `python manage.py run_billing_jobs`).
- [ ] Só então: Painel → Mercado Pago → credenciais de produção → `HABILITAR PRODUCAO`.

## Opção A — Docker Compose (servidor próprio/VPS)
```powershell
Copy-Item backend\.env.example backend\.env   # edite com valores de produção, DJANGO_SETTINGS_MODULE=config.settings.prod
```
```powershell
docker compose -f docker/docker-compose.yml --env-file backend/.env up -d --build
```
Sobe MySQL, Redis, backend (gunicorn, migrations e collectstatic no start), worker, beat e Nginx com o frontend na porta 8080. Coloque um proxy com TLS (Caddy, Traefik, Nginx + Let's Encrypt ou o balanceador do provedor) na frente.

Criar o primeiro administrador:
```powershell
docker compose -f docker/docker-compose.yml exec backend python manage.py createsuperuser
```

## Opção B — Serviços separados
- **Frontend:** `npm run build` e publique `frontend/dist` em hospedagem estática (Vercel, Netlify, Cloudflare Pages) com fallback SPA para `index.html`. Defina `VITE_API_URL` se a API estiver em outro domínio (e ajuste CORS/CSRF e cookies).
- **Backend:** qualquer host Python com `requirements-prod.txt`, `gunicorn config.wsgi`, MySQL gerenciado e, opcionalmente, Redis para Celery.

## Atualizações
`git pull` → rebuild das imagens → as migrations rodam no start do backend. Faça backup do banco antes de migrations em produção.
