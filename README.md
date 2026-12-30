# SKY TECH PAY

Plataforma de pagamentos da SKY TECH: cobranças com link individual, checkout PIX e cartão via **Mercado Pago (Orders API)**, área do cliente, assinaturas, estornos, relatórios e painel administrativo com permissões e auditoria.

| Pasta | Conteúdo |
|---|---|
| `backend/` | Django 6 + DRF (API REST, regras financeiras, integração Mercado Pago) |
| `frontend/` | React 19 + Vite + TypeScript + Tailwind + shadcn/ui |
| `docs/` | Arquitetura, banco, Mercado Pago, segurança, deploy e API |
| `docker/` | Dockerfiles, Nginx e docker-compose (MySQL + Redis) |
| `scripts/` | Setup, execução local e verificação |

## Rodando localmente (Windows)

Pré-requisitos: Python 3.13+, Node 22+. O banco local é o **SQLite do Django** — nada a instalar.

```powershell
.\scripts\setup.ps1
```

```powershell
.\scripts\dev.ps1
```

- Site público: http://localhost:5173
- Painel: http://localhost:5173/entrar — o usuário admin local é criado por `seed_dev`; a senha fica em `backend/.dev-credentials.txt` (fora do git).
- API: http://localhost:8000/api/health/

Para receber pagamentos de teste, cadastre as credenciais **de teste** do Mercado Pago em *Painel → Mercado Pago*. Veja [docs/MERCADO_PAGO.md](docs/MERCADO_PAGO.md).

## Verificações

```powershell
.\scripts\check.ps1
```

Roda ruff, checagem de migrations, testes do backend (Django), oxlint, testes (Vitest) e build do frontend.

## Documentação

- [ARCHITECTURE.md](docs/ARCHITECTURE.md) — camadas, fluxos de pagamento e webhook
- [DATABASE.md](docs/DATABASE.md) — modelos e regras de integridade
- [MERCADO_PAGO.md](docs/MERCADO_PAGO.md) — integração, sandbox, produção e webhooks
- [SECURITY.md](docs/SECURITY.md) — controles de segurança
- [DEPLOY.md](docs/DEPLOY.md) — publicação em produção
- [DEPLOY_CUBE.md](docs/DEPLOY_CUBE.md) — passo a passo na Cube Hosting (projeto único + MySQL externo)
- [API.md](docs/API.md) — endpoints
