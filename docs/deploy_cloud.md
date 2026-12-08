# Guia de Deploy em Produção (Cloud) — Finanças Pessoais

> Roteiro prático e pronto para execução em produção usando **PostgreSQL gerenciado (Supabase ou Neon)**, **Resend** (e-mail transacional), **Render / Railway / Fly.io** (API Docker) e **Vercel / Cloudflare Pages** (Frontend SPA).

---

## 1. Banco de Dados PostgreSQL — Supabase (ou Neon)

### 1.1 Criando o Banco e Obtendo as URLs
1. Crie um projeto no **Supabase** (região recomendada: `sa-east-1` — São Paulo) ou **Neon**.
2. Em **Project Settings → Database → Connection String**, obtenha **duas** strings distintas:
   - **`DATABASE_URL` (Transaction Pooler / PgBouncer — porta `6543` no Supabase):** usada pela API em runtime. Para containers Docker contínuos (Render/Railway/Fly.io), use `connection_limit=5` (`connection_limit=1` aplica-se apenas a funções Serverless como AWS Lambda/Vercel Functions e pode causar esgotamento do pool `P2024` em servidores persistentes).
     ```env
     DATABASE_URL="postgresql://postgres.<project-ref>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=5&sslmode=require"
     ```
   - **`DIRECT_URL` (Session / Conexão Direta — porta `5432` no Supabase):** usada exclusivamente pelo Prisma Migrate (`DDL`).
     ```env
     DIRECT_URL="postgresql://postgres.<project-ref>:<SENHA>@aws-0-sa-east-1.pooler.supabase.com:5432/postgres?sslmode=require"
     ```
   - *No Neon:* use o endpoint `-pooler` com `?sslmode=require` para `DATABASE_URL` e o endpoint direto (sem `-pooler`) com `?sslmode=require` para `DIRECT_URL`.

### 1.2 Aplicando Migrations e Seed Inicial
A partir da raiz do monorepo (com `DATABASE_URL` e `DIRECT_URL` apontando para o banco de produção):

```bash
npm run db:deploy
npm run db:seed
```

- `npm run db:deploy` aplica todas as migrations versionadas em `apps/api/prisma/migrations/` (incluindo todas as `CHECK` constraints e índices parciais).
- `npm run db:seed` cria/sincroniza de forma idempotente as **14 categorias padrão do sistema** (`is_system = true`).

---

## 2. E-mail Transacional — Resend (Recuperação de Senha)

1. Crie uma conta em [resend.com](https://resend.com).
2. Em **API Keys → Create API Key**, gere uma chave com permissão **Sending access** (`re_...`).
3. Configure o domínio remetente:
   - **Produção com domínio próprio:** em **Domains**, adicione seu domínio, configure os registros DNS (`SPF`/`DKIM`) e use `EMAIL_FROM="Finanças Pessoais <no-reply@seudominio.com>"`.
   - **Testes iniciais sem domínio próprio:** use `EMAIL_FROM="Finanças Pessoais <onboarding@resend.dev>"` (o plano gratuito do Resend permite enviar para o próprio e-mail cadastrado na conta Resend).
4. Configure na API:
   - `EMAIL_PROVIDER=resend`
   - `RESEND_API_KEY=re_xxxxxxxxxxxx`
   - `EMAIL_FROM="Finanças Pessoais <no-reply@seudominio.com>"`
   - `PASSWORD_RESET_TTL_MINUTES=30`

---

## 3. Deploy da API — Render / Railway / Fly.io (Docker)

### 3.1 Build Docker Multi-Stage
A API já possui `apps/api/Dockerfile` determinístico (Node 22 Alpine, Prisma Client 6 copiado do estágio `builder`, usuário non-root `node`).

- **Contexto de build:** raiz do monorepo (`.`)
- **Dockerfile Path:** `apps/api/Dockerfile`
- **Health Check Path:** `/health` (retorna `HTTP 200` com `{"status":"ok","database":"up"}`)
- **Comando local para testar o build da imagem:**
  ```bash
  docker build -f apps/api/Dockerfile -t financas-pessoais-api .
  ```

### 3.2 Gerando Segredos Criptográficos Fortes
Gere **dois segredos distintos** (mínimo 32 bytes cada):

```bash
openssl rand -hex 32   # -> JWT_ACCESS_SECRET
openssl rand -hex 32   # -> COOKIE_SECRET
```

### 3.3 Tabela Completa de Variáveis de Ambiente da API (Produção)

| Variável | Obrigatória | Exemplo em Produção | Observações |
|---|---|---|---|
| `NODE_ENV` | Sim | `production` | Definido também no `Dockerfile`. Desativa `/docs` em produção e ativa `Secure` no cookie e CSP do Helmet. |
| `HOST` | Não | `0.0.0.0` | Exigido por containers cloud. |
| `PORT` | Não | `3333` | Render/Railway/Fly podem injetar `PORT` automaticamente; a API respeita `process.env.PORT`. |
| `DATABASE_URL` | **Sim** | `postgresql://...?pgbouncer=true&connection_limit=5&sslmode=require` | Pooler (porta `6543` no Supabase). Use `connection_limit=5` em containers persistentes (`connection_limit=1` é apenas para Serverless). |
| `DIRECT_URL` | **Sim** | `postgresql://...:5432/postgres?sslmode=require` | Conexão direta para migrations. |
| `JWT_ACCESS_SECRET` | **Sim** | *(64 chars hex)* | Segredo único gerado via `openssl rand -hex 32`. |
| `JWT_ACCESS_TTL` | Não | `15m` | Manter vida curta. |
| `REFRESH_TOKEN_TTL_DAYS` | Não | `30` | Validade da sessão em dias (`1..365`). |
| `COOKIE_SECRET` | **Sim** | *(64 chars hex)* | Segredo distinto do `JWT_ACCESS_SECRET`. |
| `COOKIE_SAME_SITE` | **Sim** | `none` ou `lax` | **Ver seção 3.4 abaixo.** |
| `TRUST_PROXY` | **Sim** | `true` | Obrigatório atrás de Render/Railway/Fly.io para rate-limit e `audit_logs` registrarem o IP real do cliente. |
| `CORS_ORIGIN` | **Sim** | `https://app.seudominio.com` | URL HTTPS exata da SPA (sem barra final). Múltiplas origens separadas por vírgula. |
| `APP_WEB_URL` | **Sim** | `https://app.seudominio.com` | URL pública base da SPA usada no link de redefinição de senha. |
| `ALLOW_PUBLIC_REGISTRATION` | **Sim** | `true` *(inicial)* → `false` | Deixe `true` apenas até criar sua conta; depois mude para `false`! |
| `EMAIL_PROVIDER` | **Sim** | `resend` | Ativa envio real via Resend API. |
| `RESEND_API_KEY` | **Sim** | `re_xxxxxxxxxxxx` | Chave gerada no painel do Resend. |
| `EMAIL_FROM` | **Sim** | `Finanças Pessoais <no-reply@seudominio.com>` | Remetente verificado no Resend. |
| `PASSWORD_RESET_TTL_MINUTES` | Não | `30` | Validade do link de reset (`5..120`). |
| `LOG_LEVEL` | Não | `info` | `info` ou `warn` em produção. |

### 3.4 Quando Usar `COOKIE_SAME_SITE=none` vs `lax`
- **Domínios diferentes** (ex.: Frontend em `https://meu-app.vercel.app` e API em `https://minha-api.onrender.com`):
  - **Obrigatório usar `COOKIE_SAME_SITE=none`** (a API ativa `Secure=true` automaticamente). Sem isso, o navegador bloqueia o envio do cookie `HttpOnly` `refresh_token` em requisições cross-site (`credentials: 'include'`), causando perda de sessão ao pressionar `F5`.
- **Mesmo domínio raiz** (ex.: Frontend em `https://financas.seudominio.com` e API em `https://api.financas.seudominio.com`):
  - **Recomendado usar `COOKIE_SAME_SITE=lax`** (maior proteção CSRF nativa e compatibilidade total com navegadores com bloqueio estrito de cookies third-party como Safari/Brave).

---

## 4. Deploy do Frontend — Vercel ou Cloudflare Pages

### 4.1 Configuração do Projeto
- **Root Directory:** `apps/web`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **Variável de Ambiente:**
  - `VITE_API_URL=https://sua-api.onrender.com/api/v1` (ajustar para a URL HTTPS real da API, **sem** barra final)

### 4.2 SPA Fallback (Rotas Client-Side)
Já versionados no repositório para evitar erro `404` ao recarregar rotas como `/transactions`, `/goals`, `/calendar` ou `/reset-password?token=...`:
- **Vercel:** `apps/web/vercel.json` (rewrite `/(.*)` → `/index.html`).
- **Cloudflare Pages / Netlify:** `apps/web/public/_redirects` (`/* /index.html 200`).

---

## 5. Checklist Pós-Deploy de Segurança e Validação

Execute nesta ordem imediatamente após o primeiro deploy:

1. **Saúde da API e Banco:**
   - Acesse `GET https://sua-api/health` e confirme `HTTP 200` com `{"status":"ok","database":"up"}`.
   - Confirme que `GET https://sua-api/docs` retorna `404` em `NODE_ENV=production` (Swagger desabilitado em produção).
2. **Criar Conta Inicial & Fechar Cadastro Público:**
   - Acesse o Frontend em produção e crie sua conta (ou as contas familiares autorizadas) em `/register`.
   - No painel da API (Render/Railway/Fly.io), altere **`ALLOW_PUBLIC_REGISTRATION=false`** e reinicie o serviço.
   - Confirme que novas tentativas de cadastro em `/register` retornam `403 REGISTRATION_DISABLED`.
3. **Validar Persistência de Sessão (`HttpOnly` Cookie):**
   - Faça login no Frontend, navegue para `/dashboard` e pressione **`F5`** (recarregar página).
   - Confirme que a sessão é restaurada automaticamente via `POST /api/v1/auth/refresh` (`HTTP 200`, sem redirecionar para `/login`).
4. **Validar Recuperação de Senha Ponta a Ponta (Resend):**
   - Clique em **"Esqueci minha senha"** em `/login`, informe seu e-mail e confirme o recebimento do e-mail pelo Resend.
   - Abra o link `/reset-password?token=...`, cadastre uma nova senha, verifique que sessões antigas foram desconectadas e faça login com a nova senha.
5. **Validar Fluxo Financeiro Base:**
   - Confirme que as 14 categorias padrão aparecem em `/categories`.
   - Crie uma conta, uma transação e verifique o resumo em `/dashboard`.
