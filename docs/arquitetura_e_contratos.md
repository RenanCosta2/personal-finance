# Arquitetura, Requisitos Consolidados e Contratos — Plataforma de Finanças Pessoais

> **Documento Mestre (Fonte Única de Verdade)** mantido pelo Orquestrador Central.
> Todos os prompts enviados aos chats especialistas devem respeitar rigorosamente os contratos, nomenclaturas e invariantes definidos aqui.

---

## 1. Visão Geral e Escopo Incremental

### Fase 1 — MVP (Escopo Atual)
1. **Autenticação e Multi-usuário (Isolamento Estrito):**
   - Cadastro (controlável por variável de ambiente para uso pessoal/convidados), login, refresh token rotacionado e logout.
   - Todas as entidades de negócio pertencem a um `user_id` validado pelo token JWT.
2. **Cadastros Base:**
   - Contas bancárias/carteiras (`accounts`) para rastreio de origem/meio.
   - Cartões de crédito (`credit_cards`) com dia de fechamento e vencimento.
   - Categorias (`categories`): conjunto padrão do sistema (somente leitura) + categorias customizadas do usuário.
3. **Motor de Movimentações (`transactions`):**
   - Foco em **Receitas (`INCOME`)** e **Despesas (`EXPENSE`)**.
   - Status: `PENDING` (previsto/pendente), `CONFIRMED` (efetivado) e `CANCELLED` (cancelado/estornado).
   - Suporte a lançamentos `PENDING` com **valor indefinido** (`amount_cents = NULL`), exigindo valor positivo ao confirmar.
   - **Parcelamento no cartão de crédito:** usuário informa valor total + número de parcelas; o sistema dilui exatamente em centavos nas faturas mensais correspondentes (resto da divisão inteira alocado na 1ª parcela).
   - **Faturas (`credit_card_statements`):** agrupamento automático de lançamentos de crédito por período de fechamento e data de vencimento.
   - **Recorrências (`recurrence_rules`):** despesas/receitas fixas ou personalizadas (diária, semanal, mensal, anual, personalizada) gerando lançamentos `PENDING` de forma idempotente.
4. **Dashboard Mensal:**
   - Visão padrão por **Regime de Caixa (`settlement_on`)**, com alternância para **Regime de Competência (`occurred_on`)**.
   - Cards de resumo (Receitas, Despesas, Resultado do Mês, Previsto vs. Confirmado), gráfico por categoria, evolução mensal e resumo de faturas.

### Fase 2 — Onda 3 (Especificação Consolidada)
- **Patrimônio / Saldo Inicial (`users.initial_balance_cents` + `initial_balance_on`):** saldo inicial único do usuário com data de referência, permitindo calcular o **Patrimônio Atual Acumulado** (`Saldo Base + Receitas Confirmadas − Despesas Confirmadas` a partir da data de referência) separado do resultado mensal, sem exigir conciliação de transferências entre bancos.
- **Metas Financeiras (`financial_goals`):** suporte a **Meta Mensal de Economia (`MONTHLY_SAVINGS`)**, **Teto Mensal de Gastos (`MONTHLY_SPENDING_CAP`)** — ambos podendo ser padrão recorrente ou específico de um mês — e **Metas Futuras de Longo Prazo (`LONG_TERM_SAVINGS`)** com prazo alvo e acompanhamento de progresso.
- **Lista de Desejos (`wishlist_items`):** cálculo automático contra o **saldo livre projetado** (`availableForWishlistCents`, considerando receitas/despesas confirmadas e previstas + meta mensal de economia e teto de gastos) com **semáforo de 3 cores por margem percentual**:
  - **Verde (`GREEN`):** sobra `>= 30%` do saldo livre após o impacto mensal do item.
  - **Amarelo (`YELLOW`):** cabe no saldo livre (`>= 0`), porém com sobra `< 30%`.
  - **Vermelho (`RED`):** estoura a meta/orçamento do mês (`< 0` ou saldo livre `<= 0`).
  - Sempre acompanhado de alerta quando `undefinedPendingCount > 0`.
- **Calendário Financeiro Unificado:** consolidado diretamente sobre `transactions` (`PENDING`/`CONFIRMED`), `recurrence_rules` (materializadas de forma idempotente) e `credit_card_statements` (`closingOn`/`dueOn`), permitindo criar eventos futuros (valor definido ou indefinido) direto no dia sem duplicar tabelas.

---

## 2. Stack Tecnológica e Infraestrutura

| Camada | Tecnologia Recomendada | Justificativa |
|---|---|---|
| **Banco de Dados** | **PostgreSQL 16+** | Conformidade ACID, constraints fortes (`CHECK`, índices parciais), `BIGINT` para centavos, `DATE` sem timezone. |
| **ORM / Migrations** | **Prisma ORM** + SQL constraints nas migrations | Schema declarativo legível entre chats, tipagem automática em TS e migrations auditáveis. |
| **Backend (API)** | **Node.js 22 LTS + TypeScript + Fastify + Zod** | Alta performance, baixa verbosidade, validação rigorosa e geração de contrato OpenAPI 3.1. |
| **Frontend** | **React 19 + TypeScript + Vite + Tailwind CSS + shadcn/ui + TanStack Query + Recharts** | SPA responsiva (pronta para uso mobile/PWA), componentes acessíveis e gráficos claros. |
| **Ambiente Local** | **Docker Compose** | Paridade total com produção (PostgreSQL 16 local). |
| **Produção (Cloud)** | **PostgreSQL:** Supabase (ou Neon) · **API:** Render / Railway / Fly.io · **Front:** Vercel / Cloudflare Pages | Custo zero ou muito baixo com HTTPS nativo e alta confiabilidade. |

> **Decisão sobre Supabase:** Usar o **Supabase apenas como PostgreSQL gerenciado** (via `DATABASE_URL` com PgBouncer + `DIRECT_URL` para migrations), mantendo autenticação e regras de negócio no **nosso Backend Fastify**. Isso elimina *vendor lock-in*, permite desenvolvimento 100% local via Docker sem dependência externa e garante controle total sobre auditoria e testes.

---

## 3. Segurança (Prioridade Máxima)

1. **Autenticação:**
   - Senhas com hash **Argon2id** (nunca texto puro, nunca MD5/SHA/bcrypt legado).
   - **Access Token JWT** de vida curta (15 min) + **Refresh Token** opaco de longa duração armazenado com hash (SHA-256) no banco, entregue via cookie `HttpOnly; Secure; SameSite=Lax`, com **rotação automática** e detecção de reuso (`family_id`).
   - Flag de ambiente `ALLOW_PUBLIC_REGISTRATION` (`true`/`false`) ou fluxo de convite para controlar quem pode criar conta na instância em nuvem.
2. **Autorização (Anti-IDOR):**
   - **100% das queries** de leitura e escrita devem filtrar explicitamente pelo `user_id` extraído do JWT validado (nunca confiar em `user_id` enviado no body/params).
3. **Proteção de Rede e API:**
   - TLS/HTTPS obrigatório em produção, headers de segurança (`@fastify/helmet`), CORS estrito (apenas origem do frontend), **Rate Limiting** agressivo em `/auth/*` e geral na API.
   - Validação estrita de entrada com Zod (rejeitar campos desconhecidos quando aplicável).
4. **Dados Sensíveis e Auditoria:**
   - Jamais armazenar número completo de cartão ou CVV (no máximo os 4 últimos dígitos opcionais).
   - Logs estruturados com redação automática de `password`, `token`, `authorization`, `cookie`.
   - Tabela `audit_logs` registrando eventos críticos de autenticação e mutações financeiras.

---

## 4. Contrato Mestre de Domínio Financeiro & Nomenclatura

### 4.1 Padrões Globais
- **Banco de Dados:** `snake_case`, tabelas no plural (`credit_card_statements`).
- **JSON (API Request/Response):** `camelCase` (`amountCents`, `settlementOn`).
- **IDs:** `UUID` gerados com `gen_random_uuid()`.
- **Valores Monetários:** sempre inteiros em centavos (`BIGINT` no BD / `integer` no JSON), ex.: `R$ 150,75` → `15075`. Moeda padrão `'BRL'`. **Proibido `FLOAT`/`DOUBLE`.**
- **Datas de Calendário Financeiro:** tipo `DATE` no PostgreSQL e string ISO `"YYYY-MM-DD"` no JSON (`occurredOn`, `settlementOn`, `closingOn`, `dueOn`).
- **Timestamps de Sistema/Auditoria:** `TIMESTAMPTZ` (UTC) no PostgreSQL e ISO-8601 UTC no JSON (`createdAt`, `updatedAt`, `deletedAt`).

### 4.2 Regras Invariantes do Domínio
1. **Regra do Parcelamento (Divisão Exata em Centavos):**
   - Dado `totalAmountCents` e `totalInstallments` ($N \ge 2$):
     - `base = Math.floor(totalAmountCents / N)`
     - `remainder = totalAmountCents % N`
     - Parcela 1 recebe `base + remainder`; parcelas $2 \dots N$ recebem `base`.
     - Soma das parcelas é **sempre** idêntica a `totalAmountCents`.
2. **Regra de Fechamento de Fatura:**
   - Para uma compra no cartão em `occurredOn`:
     - Se o dia da compra for `< closingDay`, entra na fatura do mês corrente (ou conforme data de vencimento associada ao fechamento).
     - Se o dia da compra for `>= closingDay`, entra na fatura do mês seguinte.
     - Cada parcela $k$ ($1 \dots N$) entra na fatura deslocada em $k-1$ meses a partir da fatura da 1ª parcela, recebendo `settlementOn = statement.dueOn`.
3. **Regra de Status e Valor Indefinido:**
   - `status = 'CONFIRMED'` **exige** `amount_cents IS NOT NULL AND amount_cents > 0`.
   - `status = 'PENDING'` permite `amount_cents IS NULL` (valor indefinido) ou `amount_cents > 0` (valor previsto/fixo).
4. **Idempotência:**
   - Endpoints `POST` financeiros aceitam header `Idempotency-Key` (armazenado por `(user_id, key)` com TTL de 24h).
   - Geração de ocorrências de recorrência usa índice único parcial `(recurrence_rule_id, recurrence_occurrence_on)` para impedir duplicatas.

---

## 5. Roadmap de Execução dos Chats Especialistas

| Passo | Chat Especialista | Artefato / Contrato Produzido | Status |
|---|---|---|---|
| **0** | Orquestrador Central | Documento Mestre (`docs/arquitetura_e_contratos.md`) | Concluído |
| **1** | **Chat de Banco de Dados** | `prisma/schema.prisma`, `custom_constraints.sql`, `prisma/seed.ts` e `docs/contratos/01_banco_de_dados.md` | Concluído (Auditado) |
| **2** | **Chat de DevOps (Local)** | Estrutura do monorepo, `docker-compose.yml`, migration inicial consolidada, `.env.example`, scaffolds base e `docs/contratos/02_devops_infra.md` | Concluído (Auditado) |
| **3** | **Chat de Backend** | API Fastify + TS + Zod + Auth Argon2id/JWT + Domínio Financeiro + OpenAPI + Testes + `docs/contratos/03_backend_api.md` | Concluído (Auditado) |
| **4** | **Chat de Frontend** | SPA React + TS + Tailwind + Design Tokens (Dark/Light) + Telas MVP + Dashboard + `docs/contratos/04_frontend_ui.md` | Concluído (Auditado) |
| **5** | **Evolução Estruturada em 4 Ondas** | **Onda 1 (Concluída):** UX/Fluidez/Scroll/Modal Unificado/Fluxo M-3..M+3 · **Onda 2 (Concluída):** Multi-filtros/Totalizador/Filtros Dashboard/Configurações · **Onda 3 (Concluída — Fase 2):** Saldo Inicial/Patrimônio + Metas + Wishlist Semáforo + Calendário · **Onda 4A+4B (Concluídas):** Recuperação de Senha (Resend) + Hardening Cloud + Guia de Deploy (`docs/deploy_cloud.md`) · **Onda 4C (Opcional/Final):** Tutorial Onboarding | **Pronto para Produção Cloud (4A+4B Concluídas)** |
