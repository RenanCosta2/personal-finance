# Contrato Técnico 02 — DevOps, Infraestrutura Local e Fundação do Monorepo

> **Documento de Handoff (Infraestrutura & Monorepo)** para os especialistas de **Backend (Passo 3)** e **Frontend (Passo 4)**.
> Mantém paridade integral com `docs/arquitetura_e_contratos.md` e `docs/contratos/01_banco_de_dados.md`.

---

## 1. Estrutura Final do Monorepo (`npm workspaces`)

```text
financas_pessoais/
├── .editorconfig                          # UTF-8, LF, indent_size = 2 (evita conflitos CRLF no Windows)
├── .env.example                           # Variáveis padrão do Docker Compose local (versionado)
├── .env                                   # Variáveis locais do Docker Compose (ignorado pelo Git)
├── .gitignore                             # Ignora .env, node_modules, dist, logs, coverage (mantém .env.example)
├── docker-compose.yml                     # PostgreSQL 16-alpine (TZ=UTC, healthcheck pg_isready, volume persistente)
├── package.json                           # Monorepo npm workspaces: ["apps/api", "apps/web"] + scripts unificados
├── package-lock.json                      # Lockfile determinístico do monorepo
├── docs/
│   ├── arquitetura_e_contratos.md         # Documento Mestre
│   └── contratos/
│       ├── 01_banco_de_dados.md           # Contrato da camada de dados
│       └── 02_devops_infra.md             # Este documento
└── apps/
    ├── api/                               # Pacote @financas/api — Fastify 5 + TS + Prisma 6 + Zod + Vitest
    │   ├── .env.example                   # Template completo (local + produção Supabase/Neon)
    │   ├── .env                           # Configuração local de dev (ignorado pelo Git)
    │   ├── Dockerfile                     # Multi-stage de produção (node:22-alpine, non-root user `node`)
    │   ├── package.json                   # Dependências da API + prisma.seed
    │   ├── tsconfig.json                  # ES2022 + NodeNext (ESM estrito)
    │   ├── prisma/                        # Migrado integralmente da raiz (100% preservado)
    │   │   ├── schema.prisma              # Schema intacto do Passo 1
    │   │   ├── seed.ts                    # Seed idempotente das 14 categorias padrão
    │   │   └── migrations/
    │   │       ├── migration_lock.toml
    │   │       └── 20261204121126_init/
    │   │           └── migration.sql      # DDL Prisma + conteúdo integral de custom_constraints.sql
    │   └── src/
    │       ├── config/env.ts              # Carregamento e validação estrita de ambiente com Zod
    │       ├── lib/prisma.ts              # Singleton do PrismaClient
    │       └── server.ts                  # Servidor Fastify mínimo (Helmet, CORS, Pino redact, GET /health)
    └── web/                               # Pacote @financas/web — React 19 + Vite 7 + TS + Tailwind CSS 4
        ├── .env.example                   # Template VITE_API_URL (versionado)
        ├── .env                           # Configuração local de dev (ignorado pelo Git)
        ├── index.html                     # Documento raiz HTML5
        ├── package.json                   # Dependências base prontas para shadcn/ui e Dashboard
        ├── tsconfig.json                  # Bundler + strict + alias "@/*" -> "./src/*"
        ├── vite.config.ts                 # Vite + React + @tailwindcss/vite + alias "@" -> "./src"
        └── src/
            ├── vite-env.d.ts              # Tipagem ImportMetaEnv (VITE_API_URL)
            ├── index.css                  # Entrypoint Tailwind CSS v4 (@import "tailwindcss")
            ├── main.tsx                   # Bootstrap React + QueryClientProvider
            └── App.tsx                    # Placeholder mínimo validando GET /health da API
```

### Papel de Cada Pacote

| Pacote / Pasta | Nome (`package.json`) | Responsabilidade |
|---|---|---|
| Raiz (`/`) | `financas-pessoais-monorepo` | Orquestração de workspaces, Docker Compose local e scripts padronizados (`db:*`, `dev:*`, `build`, `typecheck`, `test`). |
| `apps/api` | `@financas/api` | API HTTP Fastify, validação Zod, autenticação (Passo 3), regras financeiras (Passo 3), Prisma ORM, migrations e seed. |
| `apps/web` | `@financas/web` | SPA React 19 + Vite + Tailwind CSS v4 pronta para `shadcn/ui`, consumo da API via TanStack Query e gráficos com Recharts (Passo 4). |

---

## 2. Portas, URLs e Variáveis de Ambiente (Contrato Fechado)

### Portas e Endpoints Base

| Serviço | Porta Padrão | URL Local | Observações |
|---|---|---|---|
| **PostgreSQL 16 (Docker)** | `5432` | `localhost:5432` | Banco `financas_pessoais`, `TZ=UTC`, `PGTZ=UTC`, bind `127.0.0.1:${POSTGRES_PORT:-5432}:5432`. |
| **API (`apps/api`)** | `3333` | `http://localhost:3333` | Healthcheck em `GET /health`; prefixo reservado das rotas de negócio em `/api/v1`. |
| **Web (`apps/web`)** | `5173` | `http://localhost:5173` | `strictPort: true`; consome `VITE_API_URL=http://localhost:3333/api/v1` e `/health`. |

### Tabela Completa de Variáveis de Ambiente

| Variável | Arquivo / Origem | Obrigatória | Valor Local Padrão | Diferença em Produção (Cloud / Supabase / Neon) |
|---|---|---|---|---|
| `POSTGRES_USER` | `.env` (raiz) | Não (default `postgres`) | `postgres` | Não utilizada (gerenciada pelo provedor cloud). |
| `POSTGRES_PASSWORD` | `.env` (raiz) | Não (default `postgres`) | `postgres` | Não utilizada (gerenciada pelo provedor cloud). |
| `POSTGRES_DB` | `.env` (raiz) | Não (default `financas_pessoais`) | `financas_pessoais` | Não utilizada (gerenciada pelo provedor cloud). |
| `POSTGRES_PORT` | `.env` (raiz) | Não (default `5432`) | `5432` | Não utilizada em cloud. |
| `NODE_ENV` | `apps/api/.env` | Não (default `development`) | `development` | `production` (definido também no `Dockerfile`). |
| `HOST` | `apps/api/.env` | Não (default `0.0.0.0`) | `0.0.0.0` | `0.0.0.0` (exigido em containers Render/Railway/Fly.io). |
| `PORT` | `apps/api/.env` | Não (default `3333`) | `3333` | Porta injetada pela plataforma ou `3333`. |
| `DATABASE_URL` | `apps/api/.env` | **Sim** | `postgresql://postgres:postgres@localhost:5432/financas_pessoais?schema=public` | **Supabase:** pooler PgBouncer porta `6543` (`?pgbouncer=true&connection_limit=5&sslmode=require` para containers Docker contínuos; `connection_limit=1` aplica-se apenas a funções Serverless). **Neon:** endpoint `-pooler` + `?sslmode=require`. |
| `DIRECT_URL` | `apps/api/.env` | **Sim** | `postgresql://postgres:postgres@localhost:5432/financas_pessoais?schema=public` | **Supabase:** conexão direta Session mode porta `5432` (`?sslmode=require`). **Neon:** endpoint direto sem `-pooler` + `?sslmode=require`. Usada pelo Prisma Migrate. |
| `JWT_ACCESS_SECRET` | `apps/api/.env` | **Sim** (mín. 32 chars) | Placeholder dev (`>= 32` chars) | **Obrigatório gerar segredo único** com mínimo 32 bytes randômicos (`openssl rand -hex 32`). |
| `JWT_ACCESS_TTL` | `apps/api/.env` | Não (default `15m`) | `15m` | Manter vida curta (`15m`). |
| `REFRESH_TOKEN_TTL_DAYS` | `apps/api/.env` | Não (default `30`) | `30` | Ajustável conforme política de sessão (`1` a `365`). |
| `COOKIE_SECRET` | `apps/api/.env` | **Sim** (mín. 32 chars) | Placeholder dev (`>= 32` chars) | **Obrigatório gerar segredo único** com mínimo 32 bytes randômicos (`openssl rand -hex 32`), distinto do `JWT_ACCESS_SECRET`. |
| `CORS_ORIGIN` | `apps/api/.env` | Não (default `http://localhost:5173`) | `http://localhost:5173` | URL HTTPS exata do frontend (Vercel/Cloudflare Pages). Suporta múltiplas origens separadas por vírgula. |
| `ALLOW_PUBLIC_REGISTRATION` | `apps/api/.env` | Não (default `true`) | `true` | Em uso pessoal na nuvem, definir como `false` após criar as contas autorizadas. |
| `LOG_LEVEL` | `apps/api/.env` | Não (default `info`) | `info` | `info` ou `warn` em produção. |
| `VITE_API_URL` | `apps/web/.env` | **Sim** (fallback dev) | `http://localhost:3333/api/v1` | URL HTTPS pública da API com sufixo `/api/v1` (ex.: `https://api.seudominio.com/api/v1`). |

---

## 3. Status de Validação da Infraestrutura e Banco

### Versões Instaladas e Validadas no Ambiente

| Componente | Versão Validada |
|---|---|
| Node.js (host) | `v26.13.1` (Docker de produção fixado em `node:22-alpine` LTS) |
| npm | `11.20.0` |
| Docker Engine | `29.8.1` |
| PostgreSQL (container) | `PostgreSQL 16.16` (`postgres:16-alpine`, `TIMEZONE = UTC`) |
| Prisma / `@prisma/client` | `6.19.3` |
| Fastify | `5.12.8` (`@fastify/helmet@13.2.0`, `@fastify/cors@11.4.3`) |
| TypeScript | `5.9.3` |
| Zod | `3.25.76` |
| Argon2 (`argon2id`) | `0.44.0` (hash + verify validados nativamente) |
| Vitest | `3.2.7` |
| React / Vite / Tailwind CSS | `React 19.3.1` · `Vite 7.3.8` · `Tailwind CSS 4.3.5` (`@tailwindcss/vite@4.3.5`) |
| TanStack Query / Recharts / Lucide | `@tanstack/react-query@5.108.4` · `recharts@3.11.3` · `lucide-react@0.544.0` |

### Checklist de Validações Executadas

| Verificação | Status | Evidência / Resultado |
|---|---|---|
| Migração da pasta `prisma/` | **Validado** | `schema.prisma` e `seed.ts` movidos para `apps/api/prisma/` com hash 100% idêntico; pasta raiz `prisma/` removida após validação. |
| Container PostgreSQL 16 (`TZ=UTC`) | **Validado** | `financas_pessoais_postgres` subiu *healthy* (`pg_isready`), `current_setting('TIMEZONE') = UTC`. |
| Migration inicial consolidada | **Validado** | `apps/api/prisma/migrations/20261204121126_init/migration.sql` aplicada via `npm run db:migrate` contendo o DDL Prisma + conteúdo integral de `custom_constraints.sql` (sem arquivo solto em `migrations/`). |
| Tabelas, Constraints e Índices | **Validado** | Conferido via `psql`: **11** tabelas de domínio (`+ _prisma_migrations`), **28** `CHECK` constraints (`chk_*`) e **12** índices parciais/funcionais customizados ativos no schema `public`. |
| Seed idempotente (2 execuções) | **Validado** | 1ª execução: `14 criadas, 0 atualizadas (total: 14)`. 2ª execução: `0 criadas, 14 atualizadas (total: 14)`. |
| `npm run typecheck` | **Validado** | `tsc --noEmit` aprovado em `@financas/api` e `@financas/web`. |
| `npm run build` | **Validado** | `@financas/api` (`prisma generate && tsc`) e `@financas/web` (`tsc --noEmit && vite build`) compilados com sucesso. |
| `npm test` | **Validado** | Vitest `3.2.7` executado via workspace (`--passWithNoTests`, exit code `0`). |
| `GET /health` ao vivo | **Validado** | `HTTP 200`, `{"status":"ok","database":"up","timestamp":"..."}`, `Access-Control-Allow-Origin: http://localhost:5173`, `Access-Control-Allow-Credentials: true`, `X-Content-Type-Options: nosniff`. |
| `.gitignore` de segredos | **Validado** | `git check-ignore` confirmou que `.env`, `apps/api/.env` e `apps/web/.env` estão ignorados e todos os `.env.example` permanecem versionados. |

> **Observação Operacional do Host Windows Atual (Porta `5432`):**
> Durante a validação nesta máquina, um serviço nativo do Windows (`postgres.exe`, PID `7848`) já estava ocupando exclusivamente a porta `5432`. Para validar integralmente o container Docker PostgreSQL 16 sem interromper o serviço nativo do host — preservando integralmente o contrato padrão `5432` em `docker-compose.yml`, `.env.example` e `apps/api/.env.example` — os arquivos locais não versionados `.env` e `apps/api/.env` foram ajustados temporariamente para a porta `5433`. Caso o serviço nativo do Windows seja parado, basta voltar `5433` para `5432` nos dois `.env` locais e executar `npm run db:up`.

---

## 4. Comandos Padronizados do Dia a Dia

Todos os comandos abaixo devem ser executados a partir da **raiz do monorepo** (`financas_pessoais/`):

| Comando | Ação |
|---|---|
| `npm install` | Instala dependências de todos os workspaces (`apps/api` e `apps/web`). |
| `npm run db:up` | Sobe o PostgreSQL 16-alpine via Docker Compose em background. |
| `npm run db:down` | Para e remove o container PostgreSQL local (mantém o volume persistente). |
| `npm run db:migrate` | Executa `prisma migrate dev` em `apps/api` (aplica migrations + gera client). |
| `npm run db:deploy` | Executa `prisma migrate deploy` em `apps/api` (uso em CI/CD e produção). |
| `npm run db:seed` | Executa o seed idempotente das 14 categorias padrão (`tsx prisma/seed.ts`). |
| `npm run db:studio` | Abre o Prisma Studio apontando para `apps/api/prisma/schema.prisma`. |
| `npm run dev:api` | Inicia a API Fastify em modo watch (`tsx watch src/server.ts`) na porta `3333`. |
| `npm run dev:web` | Inicia o Vite dev server na porta `5173`. |
| `npm run typecheck` | Executa `tsc --noEmit` em todos os workspaces. |
| `npm run build` | Gera Prisma Client, compila API (`dist/`) e gera bundle de produção Web (`dist/`). |
| `npm test` | Executa a suíte Vitest em todos os workspaces com script `test`. |

### Build da Imagem Docker de Produção da API

```bash
docker build -f apps/api/Dockerfile -t financas-pessoais-api .
```

Em produção (Supabase/Neon), executar antes do start da nova release:

```bash
npm run db:deploy
npm run db:seed
```

---

## 5. Instruções de Handoff

### Para o Chat de Backend (Passo 3)

1. **Runtime, TypeScript e Padrão ESM (Atenção Obrigatória):**
   - `apps/api/package.json` usa `"type": "module"`.
   - `apps/api/tsconfig.json` usa `"target": "ES2022"`, `"module": "NodeNext"`, `"moduleResolution": "NodeNext"`, `"strict": true` e `"noUncheckedIndexedAccess": true`.
   - **Regra obrigatória de imports:** todo import relativo dentro de `apps/api/src/` **exige extensão `.js`** (ex.: `import { env } from '../config/env.js';`), pois o build gera ESM puro em `dist/` via `tsc` para execução direta com `node dist/server.js`.
   - Versões base: Node `>=22` (Docker em `node:22-alpine`), TypeScript `5.9.3`, Fastify `5.12.8`, Prisma `6.19.3`, Zod `3.25.76`, Argon2 `0.44.0`, Vitest `3.2.7`.
2. **Localização do Prisma e Banco:**
   - Schema: `apps/api/prisma/schema.prisma` (não alterar sem nova migration versionada).
   - Migration inicial consolidada (já contém as 28 `CHECK` constraints e 12 índices customizados): `apps/api/prisma/migrations/20261204121126_init/migration.sql`.
   - Seed: `apps/api/prisma/seed.ts` (executado via `npm run db:seed`).
3. **Módulos Já Criados em `apps/api/src/`:**
   - `apps/api/src/config/env.ts`: carrega `.env` automaticamente (se existir) e exporta `env` validado com Zod (incluindo `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL`, `REFRESH_TOKEN_TTL_DAYS`, `COOKIE_SECRET`, `CORS_ORIGIN`, `ALLOW_PUBLIC_REGISTRATION`, `LOG_LEVEL`, `DATABASE_URL`, `DIRECT_URL`).
   - `apps/api/src/lib/prisma.ts`: exporta o singleton `prisma` (`PrismaClient`).
   - `apps/api/src/server.ts`: exporta `buildServer(): Promise<FastifyInstance>` (ideal para testes de integração com `app.inject()` sem abrir porta TCP) e só chama `app.listen(...)` quando executado diretamente como entrypoint.
4. **Plugins Fastify e Segurança:**
   - **Já registrados em `server.ts`:** `@fastify/helmet`, `@fastify/cors` (`origin` via `env.CORS_ORIGIN`, `credentials: true`), Pino logger estruturado com redação de `req.headers.authorization`, `req.headers.cookie`, `*.password`, `*.passwordHash`, `*.token`, rota `GET /health` (`SELECT 1`) e hook `onClose` desconectando o Prisma.
   - **Já instalados em `apps/api/package.json` (prontos para registrar no Passo 3):** `@fastify/cookie`, `@fastify/jwt`, `@fastify/rate-limit`, `@fastify/swagger`, `@fastify/swagger-ui`, `argon2`.
   - **Prefixo de rotas:** registrar todas as rotas de autenticação e domínio financeiro sob `/api/v1` (mantendo `/health` na raiz).
5. **Execução de Testes (Vitest):**
   - Rodar da raiz: `npm test` (ou dentro do workspace: `npm --workspace=apps/api run test`, ou watch: `npx --workspace=apps/api vitest`).
   - Padrão de arquivos detectados: `**/*.{test,spec}.ts` (excluir `dist/` já é padrão do Vitest; ao adicionar testes em `src/`, considere separar `tsconfig.build.json` excluindo `**/*.spec.ts` / `**/*.test.ts` ou colocar testes de integração em `apps/api/tests/`).

### Para o Chat de Frontend (Passo 4)

1. **Stack e Versões Instaladas (`apps/web`):**
   - `react@19.3.1`, `react-dom@19.3.1`, `vite@7.3.8`, `@vitejs/plugin-react`, `typescript@5.9.3`.
   - `tailwindcss@4.3.5` integrado via `@tailwindcss/vite@4.3.5` (CSS-first em `apps/web/src/index.css` com `@import "tailwindcss";` — sem necessidade de `tailwind.config.js`/`postcss.config.js`).
   - Bibliotecas já instaladas: `@tanstack/react-query@5.108.4` (`QueryClientProvider` já montado em `src/main.tsx`), `lucide-react@0.544.0`, `recharts@3.11.3`, `zod@3.25.76`.
2. **Alias e Prontidão para `shadcn/ui`:**
   - Alias `@/*` → `./src/*` já configurado tanto em `apps/web/tsconfig.json` (`baseUrl: "."`, `paths: { "@/*": ["./src/*"] }`) quanto em `apps/web/vite.config.ts` (`resolve.alias['@']`).
   - O projeto está pronto para inicializar e instalar componentes do `shadcn/ui` compatíveis com Tailwind v4 dentro de `apps/web` (`npx shadcn@latest init` ou configuração manual de `components.json` + `src/lib/utils.ts`).
3. **Variáveis de Ambiente e Estratégia de CORS / Cookies em Dev:**
   - `VITE_API_URL=http://localhost:3333/api/v1` (tipada em `apps/web/src/vite-env.d.ts`).
   - Healthcheck resolvido na origem da API (`new URL('/health', VITE_API_URL)` → `http://localhost:3333/health`).
   - **Estratégia em desenvolvimento:** comunicação direta cross-origin (`http://localhost:5173` → `http://localhost:3333`) com **CORS já configurado** na API (`CORS_ORIGIN=http://localhost:5173` + `credentials: true`). Todas as chamadas autenticadas/refresh devem enviar `credentials: 'include'` no `fetch` (ou `withCredentials: true` se usar cliente HTTP) para tráfego seguro do cookie `HttpOnly` de Refresh Token. Caso deseje evitar cross-origin em dev, um `server.proxy` para `/api` e `/health` pode ser adicionado opcionalmente em `vite.config.ts`, mantendo `VITE_API_URL` compatível com deploy desacoplado (Vercel/Cloudflare Pages).
