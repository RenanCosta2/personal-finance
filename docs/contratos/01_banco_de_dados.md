# Contrato Técnico 01 — Banco de Dados (MVP — Fase 1)

> **Documento de Handoff (Fonte de Verdade da Camada de Dados)** para os especialistas de **DevOps**, **Backend** e **Frontend**.
> Este contrato reflete fielmente os artefatos versionados em `prisma/` e segue o Documento Mestre (`docs/arquitetura_e_contratos.md`).

---

## 1. Arquivos Gerados e Stack de Dados

### Artefatos Versionados

| Arquivo | Papel |
|---|---|
| `prisma/schema.prisma` | Definição declarativa do datasource, generator, 9 enums, 11 models, relações, FKs, chaves únicas e índices padrão suportados pelo Prisma. |
| `prisma/migrations/custom_constraints.sql` | Script SQL complementar com 28 `CHECK` constraints e 12 índices parciais/funcionais (PostgreSQL) que o Prisma não expressa nativamente. |
| `prisma/seed.ts` | Script TypeScript idempotente que sincroniza as 14 categorias padrão do sistema (`is_system = true`, `user_id = null`). |

### Stack Alvo da Camada de Dados

- **SGBD:** PostgreSQL **16+**
  - **Local:** Docker Compose (`postgres:16-alpine` ou equivalente).
  - **Produção (Cloud):** Supabase ou Neon (PostgreSQL gerenciado com *connection pooling* via PgBouncer).
  - **UUID nativo:** utiliza `gen_random_uuid()` nativo do PostgreSQL 13+ (`pg_catalog`), sem necessidade de habilitar a extensão `pgcrypto`.
- **ORM / Migrations:** Prisma ORM **6.x** (`prisma@^6`, `@prisma/client@^6`), com `generator client { provider = "prisma-client-js" }` e `datasource db` configurado com `url = env("DATABASE_URL")` e `directUrl = env("DIRECT_URL")`.
- **Extensibilidade (Fase 2):** os models da Fase 1 (`User`, `Category`, `Transaction`, etc.) estão preparados para receber `financial_goals` e `wishlist_items` sem alterações destrutivas.

---

## 2. Diagrama ER

```mermaid
erDiagram
    users {
        uuid id PK
        varchar name "VARCHAR(120)"
        varchar email UK "VARCHAR(255), LOWER(email) ativo"
        text password_hash "Argon2id"
        enum role "user_role"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    refresh_tokens {
        uuid id PK
        uuid user_id FK
        text token_hash UK "SHA-256"
        uuid family_id "Deteccao de reuso"
        timestamptz expires_at
        timestamptz revoked_at
        varchar ip_address "VARCHAR(45) opcional"
        text user_agent "opcional"
        timestamptz created_at
    }

    accounts {
        uuid id PK
        uuid user_id FK
        varchar name "VARCHAR(80)"
        varchar institution "VARCHAR(80) opcional"
        enum type "account_type"
        varchar color "VARCHAR(7) opcional"
        boolean is_archived
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    credit_cards {
        uuid id PK
        uuid user_id FK
        uuid account_id FK "Opcional, conta padrao"
        varchar name "VARCHAR(80)"
        char last_four_digits "CHAR(4) opcional"
        bigint credit_limit_cents "Opcional, > 0"
        smallint closing_day "1..31"
        smallint due_day "1..31"
        boolean is_archived
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    credit_card_statements {
        uuid id PK
        uuid user_id FK
        uuid credit_card_id FK
        smallint reference_year "2000..2100"
        smallint reference_month "1..12"
        date closing_on
        date due_on
        enum status "statement_status"
        timestamptz paid_at "Opcional"
        timestamptz created_at
        timestamptz updated_at
    }

    categories {
        uuid id PK
        uuid user_id FK "NULL se is_system=true"
        varchar name "VARCHAR(60)"
        enum type "category_type"
        varchar icon "VARCHAR(40) opcional"
        varchar color "VARCHAR(7) opcional"
        boolean is_system
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    installment_groups {
        uuid id PK
        uuid user_id FK
        varchar description "VARCHAR(255)"
        bigint total_amount_cents "> 0"
        smallint total_installments "2..120"
        char currency "CHAR(3) default BRL"
        date purchase_on
        uuid credit_card_id FK "Opcional"
        timestamptz created_at
        timestamptz updated_at
    }

    recurrence_rules {
        uuid id PK
        uuid user_id FK
        enum type "transaction_type"
        varchar description "VARCHAR(255)"
        bigint default_amount_cents "Nullable, > 0"
        boolean is_amount_undefined
        char currency "CHAR(3) default BRL"
        uuid category_id FK
        uuid account_id FK "Opcional"
        uuid credit_card_id FK "Opcional"
        enum payment_method "payment_method"
        enum frequency "recurrence_frequency"
        smallint interval_value ">= 1, default 1"
        enum interval_unit "recurrence_interval_unit opcional"
        date start_on
        date end_on "Opcional"
        smallint day_of_month "1..31 opcional"
        boolean is_active
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    transactions {
        uuid id PK
        uuid user_id FK
        enum type "transaction_type"
        enum status "transaction_status default CONFIRMED"
        bigint amount_cents "Nullable se nao CONFIRMED"
        char currency "CHAR(3) default BRL"
        varchar description "VARCHAR(255)"
        text notes "Opcional"
        date occurred_on "Competencia"
        date settlement_on "Caixa/Vencimento"
        enum payment_method "payment_method"
        uuid category_id FK
        uuid account_id FK "Opcional"
        uuid credit_card_id FK "Opcional"
        uuid statement_id FK "Opcional"
        uuid installment_group_id FK "Opcional"
        smallint installment_number "Opcional"
        smallint total_installments "Opcional"
        uuid recurrence_rule_id FK "Opcional"
        date recurrence_occurrence_on "Opcional"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    idempotency_keys {
        uuid id PK
        uuid user_id FK
        varchar key "VARCHAR(128)"
        varchar request_method "VARCHAR(10)"
        varchar request_path "VARCHAR(255)"
        varchar request_hash "VARCHAR(64)"
        smallint response_status "Opcional"
        jsonb response_body "Opcional"
        timestamptz expires_at
        timestamptz created_at
    }

    audit_logs {
        uuid id PK
        uuid user_id FK "Opcional"
        varchar entity_type "VARCHAR(50)"
        uuid entity_id "Opcional"
        varchar action "VARCHAR(50)"
        jsonb old_values "Opcional"
        jsonb new_values "Opcional"
        varchar ip_address "VARCHAR(45) opcional"
        text user_agent "Opcional"
        timestamptz created_at
    }

    users ||--o{ refresh_tokens : "possui"
    users ||--o{ accounts : "possui"
    users ||--o{ credit_cards : "possui"
    users ||--o{ credit_card_statements : "possui"
    users |o--o{ categories : "cria customizadas"
    users ||--o{ installment_groups : "possui"
    users ||--o{ recurrence_rules : "configura"
    users ||--o{ transactions : "registra"
    users ||--o{ idempotency_keys : "possui"
    users |o--o{ audit_logs : "gera eventos"

    accounts |o--o{ credit_cards : "conta padrao pagamento"
    accounts |o--o{ recurrence_rules : "conta padrao"
    accounts |o--o{ transactions : "origem/destino"

    credit_cards ||--o{ credit_card_statements : "gera faturas"
    credit_cards |o--o{ installment_groups : "parcelamento no cartao"
    credit_cards |o--o{ recurrence_rules : "recorrencia no cartao"
    credit_cards |o--o{ transactions : "lancamento no cartao"

    credit_card_statements |o--o{ transactions : "agrupa lancamentos"
    categories ||--o{ recurrence_rules : "classifica"
    categories ||--o{ transactions : "classifica"
    installment_groups |o--o{ transactions : "gera parcelas"
    recurrence_rules |o--o{ transactions : "materializa ocorrencias"
```

---

## 3. Contrato de Modelos, Tabelas e Enums

### Mapeamento `Model Prisma` ↔ `Tabela PostgreSQL`

Todas as chaves primárias utilizam `@id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`.

| Model Prisma | Tabela PostgreSQL | Chave Primária | Multi-Tenant (`user_id`) | Soft Delete (`deleted_at`) | Relacionamentos Principais e Política `onDelete` |
|---|---|---|---|---|---|
| `User` | `users` | `id` (`UUID`) | Raiz do tenant | **Sim** | 1:N com todas as demais 10 entidades. |
| `RefreshToken` | `refresh_tokens` | `id` (`UUID`) | `NOT NULL` | Não (usa `revoked_at`) | `user` (`Cascade`). `token_hash` único. |
| `Account` | `accounts` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user` (`Restrict`); 1:N opcional com `credit_cards`, `recurrence_rules` e `transactions`. |
| `CreditCard` | `credit_cards` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user` (`Restrict`), `account?` (`SetNull`); 1:N com `credit_card_statements`, `installment_groups`, `recurrence_rules`, `transactions`. |
| `CreditCardStatement` | `credit_card_statements` | `id` (`UUID`) | `NOT NULL` | Não | `user` (`Restrict`), `creditCard` (`Restrict`); 1:N opcional com `transactions`. Único por `(credit_card_id, reference_year, reference_month)`. |
| `Category` | `categories` | `id` (`UUID`) | Nullable controlado (`is_system`) | **Sim** | `user?` (`Restrict`); 1:N com `recurrence_rules` e `transactions`. |
| `InstallmentGroup` | `installment_groups` | `id` (`UUID`) | `NOT NULL` | Não | `user` (`Restrict`), `creditCard?` (`Restrict`); 1:N opcional com `transactions`. |
| `RecurrenceRule` | `recurrence_rules` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user` (`Restrict`), `category` (`Restrict`), `account?` (`SetNull`), `creditCard?` (`Restrict`); 1:N opcional com `transactions`. |
| `Transaction` | `transactions` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user`, `category`, `account?`, `creditCard?`, `statement?`, `installmentGroup?`, `recurrenceRule?` — todos com `Restrict`. |
| `IdempotencyKey` | `idempotency_keys` | `id` (`UUID`) | `NOT NULL` | Não (TTL via `expires_at`) | `user` (`Cascade`). Único por `(user_id, key)`. |
| `AuditLog` | `audit_logs` | `id` (`UUID`) | Nullable (ex.: falha de login) | Não (imutável) | `user?` (`SetNull`). |

### Enums e Valores Literais

| Enum Prisma | Tipo PostgreSQL (`@@map`) | Valores Literais |
|---|---|---|
| `UserRole` | `user_role` | `USER`, `ADMIN` |
| `AccountType` | `account_type` | `CHECKING`, `SAVINGS`, `DIGITAL_WALLET`, `CASH`, `INVESTMENT`, `OTHER` |
| `CategoryType` | `category_type` | `INCOME`, `EXPENSE`, `BOTH` |
| `TransactionType` | `transaction_type` | `INCOME`, `EXPENSE` |
| `TransactionStatus` | `transaction_status` | `PENDING`, `CONFIRMED`, `CANCELLED` |
| `PaymentMethod` | `payment_method` | `PIX`, `DEBIT`, `CREDIT`, `CASH`, `BOLETO`, `BANK_TRANSFER`, `OTHER` |
| `StatementStatus` | `statement_status` | `OPEN`, `CLOSED`, `PAID` |
| `RecurrenceFrequency` | `recurrence_frequency` | `DAILY`, `WEEKLY`, `MONTHLY`, `YEARLY`, `CUSTOM` |
| `RecurrenceIntervalUnit` | `recurrence_interval_unit` | `DAY`, `WEEK`, `MONTH`, `YEAR` |

### Padrões Obrigatórios de Tipos

- **Precisão Monetária (`BigInt` em centavos):**
  - Campos: `credit_cards.credit_limit_cents`, `installment_groups.total_amount_cents`, `recurrence_rules.default_amount_cents`, `transactions.amount_cents`.
  - Mapeados como `BigInt` (`BIGINT` no PostgreSQL). Exemplo: `R$ 150,75` = `15075n`. Proibido uso de `Float`/`Double`.
  - Moeda em `installment_groups`, `recurrence_rules` e `transactions`: `CHAR(3)` com default `'BRL'`.
- **Datas de Calendário Financeiro (`@db.Date` — sem horário/timezone):**
  - Campos: `credit_card_statements.closing_on`, `credit_card_statements.due_on`, `installment_groups.purchase_on`, `recurrence_rules.start_on`, `recurrence_rules.end_on`, `transactions.occurred_on`, `transactions.settlement_on`, `transactions.recurrence_occurrence_on`.
- **Timestamps de Sistema e Auditoria (`@db.Timestamptz(6)` — UTC):**
  - Campos: `created_at`, `updated_at`, `deleted_at`, `expires_at`, `revoked_at`, `paid_at`.

---

## 4. Invariantes de Integridade, CHECK Constraints e Índices

### 4.1 `CHECK` Constraints (`prisma/migrations/custom_constraints.sql`)

| Tabela | Constraint | Regra Garantida no Banco |
|---|---|---|
| `accounts` | `chk_accounts_color_hex` | `color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'` |
| `credit_cards` | `chk_credit_cards_closing_day` | `closing_day BETWEEN 1 AND 31` |
| `credit_cards` | `chk_credit_cards_due_day` | `due_day BETWEEN 1 AND 31` |
| `credit_cards` | `chk_credit_cards_limit_positive` | `credit_limit_cents IS NULL OR credit_limit_cents > 0` |
| `credit_cards` | `chk_credit_cards_last_four_digits` | `last_four_digits IS NULL OR last_four_digits ~ '^[0-9]{4}$'` |
| `credit_card_statements` | `chk_credit_card_statements_reference_month` | `reference_month BETWEEN 1 AND 12` |
| `credit_card_statements` | `chk_credit_card_statements_reference_year` | `reference_year BETWEEN 2000 AND 2100` |
| `credit_card_statements` | `chk_credit_card_statements_due_after_closing` | `due_on >= closing_on` |
| `categories` | `chk_categories_ownership` | `(is_system = true AND user_id IS NULL) OR (is_system = false AND user_id IS NOT NULL)` |
| `categories` | `chk_categories_color_hex` | `color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$'` |
| `installment_groups` | `chk_installment_groups_total_amount_positive` | `total_amount_cents > 0` |
| `installment_groups` | `chk_installment_groups_total_installments` | `total_installments BETWEEN 2 AND 120` |
| `installment_groups` | `chk_installment_groups_currency_format` | `currency ~ '^[A-Z]{3}$'` |
| `recurrence_rules` | `chk_recurrence_rules_interval_positive` | `interval_value >= 1` |
| `recurrence_rules` | `chk_recurrence_rules_default_amount_positive` | `default_amount_cents IS NULL OR default_amount_cents > 0` |
| `recurrence_rules` | `chk_recurrence_rules_undefined_amount_null` | `is_amount_undefined = false OR default_amount_cents IS NULL` |
| `recurrence_rules` | `chk_recurrence_rules_custom_requires_unit` | `frequency <> 'CUSTOM' OR interval_unit IS NOT NULL` |
| `recurrence_rules` | `chk_recurrence_rules_end_after_start` | `end_on IS NULL OR end_on >= start_on` |
| `recurrence_rules` | `chk_recurrence_rules_day_of_month` | `day_of_month IS NULL OR day_of_month BETWEEN 1 AND 31` |
| `recurrence_rules` | `chk_recurrence_rules_credit_requires_card` | `payment_method <> 'CREDIT' OR credit_card_id IS NOT NULL` |
| `recurrence_rules` | `chk_recurrence_rules_currency_format` | `currency ~ '^[A-Z]{3}$'` |
| `transactions` | `chk_transactions_amount_positive` | `amount_cents IS NULL OR amount_cents > 0` |
| `transactions` | `chk_transactions_confirmed_requires_amount` | `status <> 'CONFIRMED' OR (amount_cents IS NOT NULL AND amount_cents > 0)` |
| `transactions` | `chk_transactions_installment_consistency` | Todos (`installment_group_id`, `installment_number`, `total_installments`) nulos, ou todos preenchidos com `installment_number >= 1`, `total_installments >= 2` e `installment_number <= total_installments` |
| `transactions` | `chk_transactions_statement_requires_card` | `statement_id IS NULL OR credit_card_id IS NOT NULL` |
| `transactions` | `chk_transactions_credit_requires_card` | `payment_method <> 'CREDIT' OR credit_card_id IS NOT NULL` |
| `transactions` | `chk_transactions_recurrence_occurrence_required` | `recurrence_rule_id IS NULL OR recurrence_occurrence_on IS NOT NULL` |
| `transactions` | `chk_transactions_currency_format` | `currency ~ '^[A-Z]{3}$'` |

### 4.2 Índices Únicos Parciais / Funcionais (`custom_constraints.sql`)

| Tabela | Índice | Definição | Finalidade |
|---|---|---|---|
| `users` | `uq_users_email_active` | `(LOWER(email)) WHERE deleted_at IS NULL` | Unicidade case-insensitive de e-mail entre contas ativas, permitindo recadastro após soft delete. |
| `categories` | `uq_categories_system_name_active` | `(LOWER(name)) WHERE is_system = true AND deleted_at IS NULL` | Impede nomes duplicados (case-insensitive) entre categorias padrão do sistema. |
| `categories` | `uq_categories_user_name_active` | `(user_id, LOWER(name)) WHERE is_system = false AND deleted_at IS NULL` | Impede nomes duplicados (case-insensitive) dentro das categorias de um mesmo usuário. |
| `transactions` | `uq_transactions_recurrence_occurrence` | `(recurrence_rule_id, recurrence_occurrence_on) WHERE recurrence_rule_id IS NOT NULL AND deleted_at IS NULL` | Garante idempotência na materialização de recorrências. |
| `transactions` | `uq_transactions_installment_number` | `(installment_group_id, installment_number) WHERE installment_group_id IS NOT NULL AND deleted_at IS NULL` | Impede criação duplicada da mesma parcela dentro de um `InstallmentGroup`. |

### 4.3 Índices Compostos de Performance para Dashboard e Operação

**Definidos em `custom_constraints.sql` (parciais com `WHERE deleted_at IS NULL`):**
- `transactions`:
  - `idx_transactions_dashboard_settlement` → `(user_id, settlement_on, status)` — Regime de Caixa (padrão do Dashboard).
  - `idx_transactions_dashboard_occurred` → `(user_id, occurred_on, status)` — Regime de Competência.
  - `idx_transactions_dashboard_category` → `(user_id, category_id, settlement_on)` — Agregação por categoria.
  - `idx_transactions_statement_active` → `(statement_id) WHERE statement_id IS NOT NULL AND deleted_at IS NULL` — Fechamento e totalização de faturas.
- `accounts`: `idx_accounts_user_active` → `(user_id, is_archived)`.
- `credit_cards`: `idx_credit_cards_user_active` → `(user_id, is_archived)`.
- `recurrence_rules`: `idx_recurrence_rules_active_schedule` → `(user_id, is_active, start_on)`.

**Definidos nativamente em `prisma/schema.prisma`:**
- Chaves únicas: `refresh_tokens.token_hash`, `uq_credit_card_statements_card_period (credit_card_id, reference_year, reference_month)`, `uq_idempotency_keys_user_key (user_id, key)`.
- Índices operacionais de FK/expiração/auditoria: `idx_refresh_tokens_user_id`, `idx_refresh_tokens_family_id`, `idx_refresh_tokens_expires_at`, `idx_accounts_user_id`, `idx_credit_cards_user_id`, `idx_credit_cards_account_id`, `idx_credit_card_statements_user_id`, `idx_credit_card_statements_user_status_due`, `idx_categories_user_id`, `idx_categories_system_type`, `idx_installment_groups_user_id`, `idx_installment_groups_credit_card_id`, `idx_recurrence_rules_user_id`, `idx_recurrence_rules_category_id`, `idx_transactions_user_id`, `idx_transactions_account_id`, `idx_transactions_credit_card_id`, `idx_transactions_installment_group_id`, `idx_idempotency_keys_expires_at`, `idx_audit_logs_user_created`, `idx_audit_logs_entity`, `idx_audit_logs_created_at`.

---

## 5. Dados Iniciais (Seed)

O script `prisma/seed.ts` semeia **14 categorias padrão do sistema** (`is_system = true`, `user_id = null`) com ícones Lucide (kebab-case) e cores hex válidas (`^#[0-9A-Fa-f]{6}$`):

| Tipo (`CategoryType`) | Nome | Ícone (Lucide) | Cor Hex |
|---|---|---|---|
| `EXPENSE` | Alimentação | `utensils` | `#F97316` |
| `EXPENSE` | Moradia | `home` | `#6366F1` |
| `EXPENSE` | Transporte | `car` | `#3B82F6` |
| `EXPENSE` | Saúde | `heart-pulse` | `#EF4444` |
| `EXPENSE` | Educação | `graduation-cap` | `#8B5CF6` |
| `EXPENSE` | Lazer | `gamepad-2` | `#EC4899` |
| `EXPENSE` | Assinaturas | `repeat` | `#06B6D4` |
| `EXPENSE` | Compras | `shopping-bag` | `#F59E0B` |
| `EXPENSE` | Contas Fixas | `receipt` | `#64748B` |
| `INCOME` | Salário | `briefcase` | `#10B981` |
| `INCOME` | Freelance | `laptop` | `#14B8A6` |
| `INCOME` | Investimentos | `trending-up` | `#22C55E` |
| `INCOME` | Reembolso | `rotate-ccw` | `#84CC16` |
| `BOTH` | Outros | `tag` | `#94A3B8` |

### Decisão de Modelagem e Garantia de Idempotência
- **Categoria `"Outros"` como `BOTH`:** como `uq_categories_system_name_active` garante unicidade por `LOWER(name)` entre categorias de sistema, `"Outros"` utiliza `CategoryType.BOTH` para atender tanto Despesas quanto Receitas sem violar a constraint nem gerar opções duplicadas na UI.
- **Idempotência:** toda a sincronização executa dentro de uma única transação (`prisma.$transaction`). Para cada categoria, busca por `{ isSystem: true, userId: null, deletedAt: null, name: { equals, mode: 'insensitive' } }`: se existir, atualiza metadados (`name`, `type`, `icon`, `color`); caso contrário, cria. Pode ser reexecutado infinitas vezes sem criar duplicatas nem falhar.

---

## 6. Instruções de Handoff para os Próximos Especialistas

### Para DevOps

1. **Dependências e Versões:**
   - Instalar `prisma@^6` (devDependency), `@prisma/client@^6` (dependency) e `tsx` para execução do seed.
   - Configurar no `package.json`:
     ```json
     "prisma": {
       "seed": "tsx prisma/seed.ts"
     }
     ```
2. **Variáveis de Ambiente Obrigatórias:**
   - **Local (Docker PostgreSQL 16):** ambas podem apontar para o mesmo container:
     ```env
     DATABASE_URL="postgresql://postgres:postgres@localhost:5432/financas_pessoais?schema=public"
     DIRECT_URL="postgresql://postgres:postgres@localhost:5432/financas_pessoais?schema=public"
     ```
   - **Produção (Supabase / Neon):**
     - `DATABASE_URL`: string com *connection pooler* (PgBouncer / Transaction mode, ex.: porta `6543` no Supabase com `?pgbouncer=true&connection_limit=1` ou endpoint `-pooler` no Neon + `sslmode=require`).
     - `DIRECT_URL`: string de conexão direta (Session mode / porta `5432` + `sslmode=require`), utilizada automaticamente pelo Prisma Migrate para DDL.
3. **Ordem de Inicialização, Migration Inicial, Constraints e Seed:**
   - **Ambiente Local (primeira vez — criação da migration versionada):**
     1. Subir o PostgreSQL 16 via `docker compose up -d` e aguardar *healthcheck* (`pg_isready`).
     2. Gerar o SQL base sem aplicar: `npx prisma migrate dev --name init --create-only`.
     3. Anexar integralmente o conteúdo de `prisma/migrations/custom_constraints.sql` ao final do arquivo `prisma/migrations/<timestamp>_init/migration.sql` gerado (ou em uma segunda migration dedicada `--create-only`).
        > **Atenção operacional:** após incorporar o conteúdo de `custom_constraints.sql` na pasta `<timestamp>_init/migration.sql`, mover ou remover o arquivo solto `prisma/migrations/custom_constraints.sql` (ou mantê-lo fora de `prisma/migrations/`, ex.: em `prisma/sql/`), evitando que ferramentas ou inspeções de diretório confundam arquivos soltos dentro de `prisma/migrations/`.
     4. Aplicar migrations e gerar o Prisma Client: `npx prisma migrate dev`.
     5. Executar o seed: `npx prisma db seed`.
   - **Ambiente Cloud (Supabase / Neon — CI/CD e produção):**
     1. Garantir `DATABASE_URL` e `DIRECT_URL` configuradas como *secrets*.
     2. Aplicar migrations versionadas (que já contêm o `custom_constraints.sql` embutido): `npx prisma migrate deploy`.
     3. Executar o seed idempotente: `npx prisma db seed`.
     4. Gerar client no build da API: `npx prisma generate`.

### Para Backend

1. **Serialização de `BigInt` em JSON:**
   - Os campos `amountCents`, `creditLimitCents`, `totalAmountCents` e `defaultAmountCents` são retornados como `bigint` pelo Prisma Client.
   - `JSON.stringify` lança `TypeError` ao encontrar `bigint` nativo. Converter explicitamente na camada de DTO/mapper para `number` (validando `<= BigInt(Number.MAX_SAFE_INTEGER)`) na saída e de `number` (inteiro validado via Zod `.int().positive()`) para `BigInt(value)` na entrada.
   - Na criação de parcelamentos (`InstallmentGroup` + N `Transaction`), aplicar a divisão inteira em `bigint` dentro de `prisma.$transaction`, alocando o resto (`total % n`) na 1ª parcela.
2. **Leitura e Escrita Segura de `@db.Date` (Sem Desvio de Fuso Horário):**
   - O Prisma retorna colunas `@db.Date` como `Date` JavaScript ancoradas em `00:00:00.000Z` (UTC).
   - **Nunca** usar métodos locais (`getDate()`, `getMonth()`, `getFullYear()`, `new Date(y, m, d)`) sobre campos `@db.Date` — em servidores com fuso diferente de UTC (ex.: `America/Sao_Paulo`, UTC-3), isso desloca a data em 1 dia.
   - **Regra obrigatória:** trafegar datas financeiras na API como string ISO `"YYYY-MM-DD"`, construir para escrita com `new Date(isoDate + 'T00:00:00.000Z')` e serializar na leitura com `date.toISOString().slice(0, 10)` (sempre via UTC).
3. **Isolamento Multi-Tenant (`user_id`) e Soft Delete (`deleted_at IS NULL`):**
   - **100% das queries** devem filtrar pelo `userId` extraído do JWT validado (nunca confiar em `userId` do payload) e incluir `deletedAt: null` nas entidades com soft delete (`users`, `accounts`, `credit_cards`, `categories`, `recurrence_rules`, `transactions`).
   - Em toda operação de escrita com FKs opcionais/obrigatórias (`accountId`, `creditCardId`, `statementId`, `categoryId`, `installmentGroupId`, `recurrenceRuleId`), validar previamente que o recurso referenciado existe, está ativo (`deletedAt: null`) e pertence ao `userId` autenticado — para `Category`, aceitar `userId === authUserId` ou `isSystem === true`.
   - Ao listar categorias por tipo de transação, incluir `type: { in: [transactionType, 'BOTH'] }` para expor corretamente a categoria `"Outros"` (`BOTH`).
   - Ao cadastrar/autenticar usuário, normalizar `email` com `.trim().toLowerCase()` e consultar com `findFirst({ where: { email: normalizedEmail, deletedAt: null } })` (a unicidade está no índice parcial `uq_users_email_active`, não em `@unique`).
   - Como as FKs de domínio usam `onDelete: Restrict`, exclusões na aplicação devem sempre usar **soft delete** (`deletedAt: new Date()`), preservando integridade histórica e auditoria.
4. **Idempotência (`idempotency_keys` e Recorrências):**
   - Endpoints `POST` financeiros devem ler o header opcional `Idempotency-Key`, calcular `requestHash` (SHA-256 do método + rota + body normalizado) e consultar/gravar por chave composta `userId_key` (`uq_idempotency_keys_user_key`) com TTL padrão de 24h (`expiresAt`).
   - Se a chave existir e ainda não expirou: retornar o `responseStatus`/`responseBody` salvos quando `requestHash` coincidir, ou `409 Conflict` se o payload divergir.
   - Na materialização de ocorrências de `RecurrenceRule`, tratar violação de unicidade (`P2002`) em `uq_transactions_recurrence_occurrence` como operação idempotente (no-op / já materializada).
   - Agendar/rotinar limpeza periódica de registros expirados em `idempotency_keys` e `refresh_tokens` aproveitando os índices em `expires_at`.


---

## 7. Evolução Fase 2 / Onda 3 (Patrimônio Inicial, Metas Financeiras e Lista de Desejos)

### 7.1 Migration Aditiva e Resumo das Alterações

- **Migration:** `apps/api/prisma/migrations/20261204153540_phase2_goals_wishlist_balance/migration.sql` (100% aditiva; preserva integralmente `20261204121126_init`, dados existentes e as 14 categorias de sistema do seed).
- **Schema:** `apps/api/prisma/schema.prisma` atualizado com todas as `CHECK` constraints e índices parciais embutidos diretamente no `migration.sql` (sem arquivos `.sql` soltos em `migrations/`).

#### Alterações em Entidades Existentes
- **`User` (`users`):**
  - `initialBalanceCents BigInt? @map("initial_balance_cents")` — permite `0` ou valor negativo (ex.: cheque especial).
  - `initialBalanceOn DateTime? @map("initial_balance_on") @db.Date` — data de referência para cálculo do Patrimônio Atual Acumulado (`Saldo Base + Receitas Confirmadas − Despesas Confirmadas` a partir de `initial_balance_on`).
  - Relações adicionadas: `financialGoals FinancialGoal[]` e `wishlistItems WishlistItem[]`.
- **`Transaction` (`transactions`):**
  - Relação reversa adicionada: `wishlistItems WishlistItem[]`.
- **`CreditCardStatement` (`credit_card_statements`):**
  - Novos índices compostos para acelerar o **Calendário Financeiro Unificado** (consultas por intervalo de mês sem dependência de `status`):
    - `idx_credit_card_statements_user_due_on` em `(user_id, due_on)`
    - `idx_credit_card_statements_user_closing_on` em `(user_id, closing_on)`

#### Novos Enums (`Prisma` ↔ `PostgreSQL`)

| Enum Prisma | Tipo PostgreSQL (`@@map`) | Valores Literais |
|---|---|---|
| `GoalType` | `goal_type` | `MONTHLY_SAVINGS`, `MONTHLY_SPENDING_CAP`, `LONG_TERM_SAVINGS` |
| `GoalStatus` | `goal_status` | `ACTIVE`, `COMPLETED`, `ARCHIVED` |
| `WishlistPriority` | `wishlist_priority` | `LOW`, `MEDIUM`, `HIGH` |
| `WishlistStatus` | `wishlist_status` | `WANTING`, `PURCHASED`, `DISCARDED` |

#### Novas Tabelas

| Model Prisma | Tabela PostgreSQL | Chave Primária | Multi-Tenant (`user_id`) | Soft Delete (`deleted_at`) | Relacionamentos e `onDelete` |
|---|---|---|---|---|---|
| `FinancialGoal` | `financial_goals` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user` (`Restrict`). |
| `WishlistItem` | `wishlist_items` | `id` (`UUID`) | `NOT NULL` | **Sim** | `user` (`Restrict`), `purchasedTransaction?` (`SetNull`). |

- **Calendário Financeiro Unificado:** consolidado diretamente sobre `transactions`, `recurrence_rules` e `credit_card_statements` — nenhuma nova tabela foi necessária.

### 7.2 Diagrama ER Complementar (Fase 2 / Onda 3)

```mermaid
erDiagram
    users {
        uuid id PK
        varchar email UK
        bigint initial_balance_cents "Opcional, pode ser <= 0"
        date initial_balance_on "Opcional, pareado com cents"
        timestamptz deleted_at "Soft delete"
    }

    transactions {
        uuid id PK
        uuid user_id FK
        enum type "transaction_type"
        enum status "transaction_status"
        bigint amount_cents
        date settlement_on
        timestamptz deleted_at "Soft delete"
    }

    financial_goals {
        uuid id PK
        uuid user_id FK
        enum type "goal_type"
        enum status "goal_status default ACTIVE"
        varchar name "VARCHAR(120)"
        bigint target_amount_cents "> 0"
        bigint current_amount_cents ">= 0, default 0"
        char currency "CHAR(3) default BRL"
        smallint reference_year "2000..2100 opcional"
        smallint reference_month "1..12 opcional"
        date target_on "Obrigatorio se LONG_TERM_SAVINGS"
        text notes "Opcional"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    wishlist_items {
        uuid id PK
        uuid user_id FK
        varchar name "VARCHAR(160)"
        bigint price_cents "> 0"
        smallint planned_installments "1..120, default 1"
        char currency "CHAR(3) default BRL"
        enum priority "wishlist_priority default MEDIUM"
        enum status "wishlist_status default WANTING"
        char target_month "CHAR(7) YYYY-MM opcional"
        text url "Opcional"
        text notes "Opcional"
        timestamptz purchased_at "Apenas se PURCHASED"
        uuid purchased_transaction_id FK "Opcional, SetNull"
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at "Soft delete"
    }

    users ||--o{ financial_goals : "define metas"
    users ||--o{ wishlist_items : "registra desejos"
    users ||--o{ transactions : "registra"
    transactions |o--o{ wishlist_items : "compra efetivada"
```

### 7.3 Novas `CHECK` Constraints e Índices (Fase 2 / Onda 3)

#### `CHECK` Constraints Adicionadas (11)

| Tabela | Constraint | Regra Garantida no Banco |
|---|---|---|
| `users` | `chk_users_initial_balance_pair` | `(initial_balance_cents IS NULL AND initial_balance_on IS NULL) OR (initial_balance_cents IS NOT NULL AND initial_balance_on IS NOT NULL)` |
| `financial_goals` | `chk_financial_goals_target_positive` | `target_amount_cents > 0` |
| `financial_goals` | `chk_financial_goals_current_non_negative` | `current_amount_cents >= 0` |
| `financial_goals` | `chk_financial_goals_currency_format` | `currency ~ '^[A-Z]{3}$'` |
| `financial_goals` | `chk_financial_goals_period_consistency` | `(reference_year IS NULL AND reference_month IS NULL) OR (reference_year IS NOT NULL AND reference_month IS NOT NULL AND reference_year BETWEEN 2000 AND 2100 AND reference_month BETWEEN 1 AND 12)` |
| `financial_goals` | `chk_financial_goals_type_fields` | `(type = 'LONG_TERM_SAVINGS' AND target_on IS NOT NULL AND reference_year IS NULL AND reference_month IS NULL) OR (type IN ('MONTHLY_SAVINGS', 'MONTHLY_SPENDING_CAP') AND target_on IS NULL)` |
| `wishlist_items` | `chk_wishlist_items_price_positive` | `price_cents > 0` |
| `wishlist_items` | `chk_wishlist_items_planned_installments` | `planned_installments BETWEEN 1 AND 120` |
| `wishlist_items` | `chk_wishlist_items_currency_format` | `currency ~ '^[A-Z]{3}$'` |
| `wishlist_items` | `chk_wishlist_items_target_month_format` | `target_month IS NULL OR target_month ~ '^2[0-9]{3}-(0[1-9]|1[0-2])$'` |
| `wishlist_items` | `chk_wishlist_items_purchased_at` | `status = 'PURCHASED' OR purchased_at IS NULL` |

#### Novos Índices (Parciais, Únicos e Compostos)

| Tabela | Índice | Definição | Finalidade |
|---|---|---|---|
| `financial_goals` | `uq_financial_goals_monthly_default_active` | `UNIQUE (user_id, type) WHERE type IN ('MONTHLY_SAVINGS', 'MONTHLY_SPENDING_CAP') AND reference_year IS NULL AND status = 'ACTIVE' AND deleted_at IS NULL` | Garante no máximo 1 meta mensal padrão ativa por tipo/usuário. |
| `financial_goals` | `uq_financial_goals_monthly_period_active` | `UNIQUE (user_id, type, reference_year, reference_month) WHERE reference_year IS NOT NULL AND status = 'ACTIVE' AND deleted_at IS NULL` | Garante no máximo 1 override mensal ativo por tipo/mês/usuário. |
| `financial_goals` | `idx_financial_goals_user_active` | `(user_id, type, status) WHERE deleted_at IS NULL` | Consultas de metas ativas/arquivadas por usuário e tipo. |
| `financial_goals` | `idx_financial_goals_user_id` | `(user_id)` | Índice padrão de FK. |
| `wishlist_items` | `idx_wishlist_items_user_status` | `(user_id, status, priority) WHERE deleted_at IS NULL` | Listagem da Wishlist ordenada por status e prioridade. |
| `wishlist_items` | `idx_wishlist_items_user_id` | `(user_id)` | Índice padrão de FK. |
| `wishlist_items` | `idx_wishlist_items_purchased_tx` | `(purchased_transaction_id)` | Vínculo opcional com a transação gerada ao marcar item como comprado. |
| `credit_card_statements` | `idx_credit_card_statements_user_due_on` | `(user_id, due_on)` | Consultas por vencimento de fatura no Calendário Financeiro Unificado. |
| `credit_card_statements` | `idx_credit_card_statements_user_closing_on` | `(user_id, closing_on)` | Consultas por fechamento de fatura no Calendário Financeiro Unificado. |

### 7.4 Instruções de Handoff para o Backend (Onda 3)

1. **Conversão Explícita de `BigInt`:**
   - Novos campos `BigInt`: `users.initialBalanceCents`, `financial_goals.targetAmountCents`, `financial_goals.currentAmountCents` e `wishlist_items.priceCents`.
   - Sempre converter para `number` na camada de serialização DTO (validando `Math.abs` / limite seguro `Number.MAX_SAFE_INTEGER`) e de inteiro validado via Zod para `BigInt(value)` na escrita.
   - **Atenção em `users.initialBalanceCents`:** diferentemente dos demais valores monetários, `initialBalanceCents` **aceita `0` e valores negativos** (cheque especial). Valide no Zod com `.int()` (sem `.positive()`), e sempre grave ou limpe em par com `initialBalanceOn` para respeitar `chk_users_initial_balance_pair`.
   - **Atenção em `financial_goals.currentAmountCents`:** aceita `0` (`>= 0`, validar com `.int().min(0)`).
   - **Datas `@db.Date`:** aplicar a mesma regra UTC da Seção 6 para `users.initialBalanceOn` e `financial_goals.targetOn` (`new Date(isoDate + 'T00:00:00.000Z')` na escrita e `date.toISOString().slice(0, 10)` na leitura).
2. **Regra de Precedência para Metas Mensais (`MONTHLY_SAVINGS` e `MONTHLY_SPENDING_CAP`):**
   - Ao resolver a meta vigente de um usuário para um determinado `(year, month)` e `type`:
     1. Buscar primeiro um **override específico do mês**: `WHERE user_id = :userId AND type = :type AND reference_year = :year AND reference_month = :month AND status = 'ACTIVE' AND deleted_at IS NULL`.
     2. Caso não exista, aplicar fallback para a **meta mensal padrão**: `WHERE user_id = :userId AND type = :type AND reference_year IS NULL AND reference_month IS NULL AND status = 'ACTIVE' AND deleted_at IS NULL`.
   - A mesma precedência deve ser usada no cálculo do saldo livre projetado (`availableForWishlistCents`) do semáforo da Lista de Desejos.
3. **Tratamento de Conflito (`P2002`) nos Índices Únicos de Metas:**
   - Ao criar ou reativar (`status = 'ACTIVE'`) uma `FinancialGoal`, capturar erro `PrismaClientKnownRequestError` com código `P2002` nos índices `uq_financial_goals_monthly_default_active` ou `uq_financial_goals_monthly_period_active` e traduzir para **`409 Conflict`** com mensagem clara orientando o usuário a editar ou arquivar a meta ativa existente (ou oferecer fluxo de substituição atômica em `$transaction` marcando a anterior como `ARCHIVED` antes de criar a nova).
4. **Integridade de `WishlistItem` e `purchasedTransactionId`:**
   - Ao marcar um item como `PURCHASED`, definir `purchasedAt = new Date()` e, caso vinculado a uma transação (`purchasedTransactionId`), validar que a transação pertence ao mesmo `userId` e possui `deletedAt: null` (anti-IDOR).
   - Ao reverter um item de `PURCHASED` para `WANTING` ou `DISCARDED`, **limpar obrigatoriamente `purchasedAt: null`** (exigido por `chk_wishlist_items_purchased_at`) e avaliar desvincular `purchasedTransactionId: null`.
   - Sempre filtrar todas as queries em `financial_goals` e `wishlist_items` por `userId` do JWT e `deletedAt: null`.


---

## 8. Evolução Onda 4 (Recuperação de Senha — `password_reset_tokens`)

### 8.1 Migration Aditiva e Model Adicionado

- **Migration:** `apps/api/prisma/migrations/20261204164820_phase3_password_reset_tokens/migration.sql` (100% aditiva; preserva integralmente `20261204121126_init`, `20261204153540_phase2_goals_wishlist_balance`, dados existentes e as 14 categorias de sistema).
- **Schema:** `apps/api/prisma/schema.prisma` atualizado com o model `PasswordResetToken` (`@@map("password_reset_tokens")`) e relação reversa `passwordResetTokens PasswordResetToken[]` em `User`.

#### Estrutura de `PasswordResetToken` (`password_reset_tokens`)

| Campo Prisma | Coluna PostgreSQL | Tipo / Restrição | Finalidade |
|---|---|---|---|
| `id` | `id` | `UUID PK DEFAULT gen_random_uuid()` | Identificador único do registro. |
| `userId` | `user_id` | `UUID NOT NULL` (`FK → users(id) ON DELETE CASCADE`) | Usuário dono da solicitação de redefinição. |
| `tokenHash` | `token_hash` | `TEXT NOT NULL UNIQUE` | Hash **SHA-256** do token opaco (jamais armazenar token em texto puro). |
| `expiresAt` | `expires_at` | `TIMESTAMPTZ(6) NOT NULL` | Expiração curta do token em UTC. |
| `usedAt` | `used_at` | `TIMESTAMPTZ(6)` (nullable) | Carimbo de uso único; preenchido na confirmação da troca de senha ou na invalidação antecipada. |
| `ipAddress` | `ip_address` | `VARCHAR(45)` (nullable) | IP de origem da solicitação (IPv4/IPv6). |
| `userAgent` | `user_agent` | `TEXT` (nullable) | User-Agent da solicitação para auditoria. |
| `createdAt` | `created_at` | `TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP` | Instante de emissão em UTC. |

### 8.2 `CHECK` Constraint e Índices (`password_reset_tokens`)

- **`CHECK` Constraint:**
  - `chk_password_reset_tokens_expires_after_created`: `expires_at > created_at` — impede criação de tokens já expirados ou com timestamp inválido.
- **Índices:**
  - `password_reset_tokens_token_hash_key`: `UNIQUE (token_hash)` — busca direta O(log n) na validação do token recebido no link.
  - `idx_password_reset_tokens_user_id`: `(user_id)` — índice padrão de FK.
  - `idx_password_reset_tokens_expires_at`: `(expires_at)` — limpeza periódica de tokens expirados.
  - `idx_password_reset_tokens_user_unused`: `(user_id, expires_at) WHERE used_at IS NULL` — índice parcial para localizar/invalidar rapidamente tokens ativos pendentes de um usuário.

### 8.3 Regras de Handoff para o Backend (Onda 4)

1. **Apenas SHA-256 no Banco:** gerar token opaco criptograficamente seguro (`crypto.randomBytes(32).toString('hex')` ou base64url), enviar o token bruto exclusivamente pelo canal de e-mail (Resend) e persistir **apenas** `sha256(token)` em `token_hash`.
2. **TTL Curto (30 minutos):** definir `expiresAt = new Date(Date.now() + 30 * 60 * 1000)` (sempre estritamente maior que `createdAt` para respeitar `chk_password_reset_tokens_expires_after_created`).
3. **Invalidação de Tokens Anteriores Não Usados:** ao gerar um novo token de recuperação para o mesmo usuário, invalidar atomicamente em `$transaction` todos os registros anteriores em aberto (`WHERE user_id = :userId AND used_at IS NULL`, marcando `used_at = NOW()` ou removendo-os) antes de inserir o novo registro, aproveitando o índice parcial `idx_password_reset_tokens_user_unused`.
4. **Uso Único Atômico e Revogação de Sessões:** na confirmação da nova senha (`POST /auth/reset-password`), executar dentro de `prisma.$transaction` um `updateMany` condicional (`WHERE id = :tokenId AND used_at IS NULL AND expires_at > NOW()`, setando `used_at = NOW()`) verificando `count === 1` para eliminar *race conditions* de duplo clique/replay; na mesma transação, atualizar `users.password_hash` (Argon2id), revogar todos os `refresh_tokens` ativos do usuário (`revoked_at = NOW()`) e registrar evento em `audit_logs`.
5. **Proteção contra Enumeração de E-mail:** o endpoint de solicitação (`POST /auth/forgot-password`) deve retornar sempre a mesma resposta neutra (`200`/`202`) independentemente de o e-mail existir ou estar ativo.
