# Segurança

## Credenciais e segredos
- Access Token e assinatura do webhook criptografados no banco (Fernet). A API devolve só máscara/“configurado”; o frontend recebe apenas a Public Key.
- Logs em JSON passam por `RedactSecretsFilter` (tokens `APP_USR-`/`TEST-`, `Bearer`, senhas, `card_token_id`). Auditoria remove chaves sensíveis.
- `.env` fora do git; `.env.example` sem valores reais. Produção recusa iniciar sem `DJANGO_SECRET_KEY` e `FIELD_ENCRYPTION_KEY` fortes.

## Autenticação e autorização
- JWT de acesso curto (15 min) mantido só em memória; refresh em cookie `httpOnly`, `SameSite=Lax`, `Secure` em produção, restrito a `/api/auth/`, com rotação e blacklist.
- Limite de tentativas em login/cadastro/recuperação (`auth` 10/min), consulta de cobrança (10/min) e checkout (20/min).
- Recuperação de senha não revela se o e-mail existe; validadores de senha do Django.
- RBAC por permissões em cada endpoint do painel (`PanelPermission`), não só no menu.
- Isolamento do cliente: toda consulta da área do cliente é filtrada pelo cliente do usuário logado; acesso a recurso de outro cliente retorna 404.

## Pagamentos
- O valor nunca vem do navegador: o total é calculado no servidor e conferido de novo na resposta do gateway.
- Dados de cartão são tokenizados pelo Brick do Mercado Pago; o servidor só recebe o token.
- Aprovação só por consulta à API oficial; páginas de retorno não alteram status.
- Idempotência: `X-Idempotency-Key` em toda criação/estorno; chaves únicas em pagamentos, estornos, eventos e lançamentos.
- Bloqueio de linha (`select_for_update`) ao iniciar pagamento e estornar; pagamento duplicado é sinalizado para estorno.
- Produção do Mercado Pago só com confirmação explícita.

## Web
- Produção: HTTPS obrigatório (redirect, HSTS 1 ano, cookies `Secure`), `X-Frame-Options: DENY`, `nosniff`, CORS e CSRF restritos aos domínios configurados.
- Links de cobrança com 256 bits de entropia; página pública mostra só o primeiro nome do cliente.
- Exportação CSV neutraliza fórmulas (`=`, `+`, `-`, `@`).
- Erros 500 não expõem detalhes; cada requisição tem `X-Request-ID` para rastreio.
