-- CreateEnum
CREATE TYPE "user_role" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "account_type" AS ENUM ('CHECKING', 'SAVINGS', 'DIGITAL_WALLET', 'CASH', 'INVESTMENT', 'OTHER');

-- CreateEnum
CREATE TYPE "category_type" AS ENUM ('INCOME', 'EXPENSE', 'BOTH');

-- CreateEnum
CREATE TYPE "transaction_type" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "transaction_status" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "payment_method" AS ENUM ('PIX', 'DEBIT', 'CREDIT', 'CASH', 'BOLETO', 'BANK_TRANSFER', 'OTHER');

-- CreateEnum
CREATE TYPE "statement_status" AS ENUM ('OPEN', 'CLOSED', 'PAID');

-- CreateEnum
CREATE TYPE "recurrence_frequency" AS ENUM ('DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY', 'CUSTOM');

-- CreateEnum
CREATE TYPE "recurrence_interval_unit" AS ENUM ('DAY', 'WEEK', 'MONTH', 'YEAR');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "user_role" NOT NULL DEFAULT 'USER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "accounts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(80) NOT NULL,
    "institution" VARCHAR(80),
    "type" "account_type" NOT NULL,
    "color" VARCHAR(7),
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_cards" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "account_id" UUID,
    "name" VARCHAR(80) NOT NULL,
    "last_four_digits" CHAR(4),
    "credit_limit_cents" BIGINT,
    "closing_day" SMALLINT NOT NULL,
    "due_day" SMALLINT NOT NULL,
    "is_archived" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "credit_cards_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "credit_card_statements" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "credit_card_id" UUID NOT NULL,
    "reference_year" SMALLINT NOT NULL,
    "reference_month" SMALLINT NOT NULL,
    "closing_on" DATE NOT NULL,
    "due_on" DATE NOT NULL,
    "status" "statement_status" NOT NULL DEFAULT 'OPEN',
    "paid_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "credit_card_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "name" VARCHAR(60) NOT NULL,
    "type" "category_type" NOT NULL,
    "icon" VARCHAR(40),
    "color" VARCHAR(7),
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "installment_groups" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "total_amount_cents" BIGINT NOT NULL,
    "total_installments" SMALLINT NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "purchase_on" DATE NOT NULL,
    "credit_card_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "installment_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recurrence_rules" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "description" VARCHAR(255) NOT NULL,
    "default_amount_cents" BIGINT,
    "is_amount_undefined" BOOLEAN NOT NULL DEFAULT false,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "category_id" UUID NOT NULL,
    "account_id" UUID,
    "credit_card_id" UUID,
    "payment_method" "payment_method" NOT NULL,
    "frequency" "recurrence_frequency" NOT NULL,
    "interval_value" SMALLINT NOT NULL DEFAULT 1,
    "interval_unit" "recurrence_interval_unit",
    "start_on" DATE NOT NULL,
    "end_on" DATE,
    "day_of_month" SMALLINT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "recurrence_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "transactions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "transaction_type" NOT NULL,
    "status" "transaction_status" NOT NULL DEFAULT 'CONFIRMED',
    "amount_cents" BIGINT,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "description" VARCHAR(255) NOT NULL,
    "notes" TEXT,
    "occurred_on" DATE NOT NULL,
    "settlement_on" DATE NOT NULL,
    "payment_method" "payment_method" NOT NULL,
    "category_id" UUID NOT NULL,
    "account_id" UUID,
    "credit_card_id" UUID,
    "statement_id" UUID,
    "installment_group_id" UUID,
    "installment_number" SMALLINT,
    "total_installments" SMALLINT,
    "recurrence_rule_id" UUID,
    "recurrence_occurrence_on" DATE,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "key" VARCHAR(128) NOT NULL,
    "request_method" VARCHAR(10) NOT NULL,
    "request_path" VARCHAR(255) NOT NULL,
    "request_hash" VARCHAR(64) NOT NULL,
    "response_status" SMALLINT,
    "response_body" JSONB,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID,
    "entity_type" VARCHAR(50) NOT NULL,
    "entity_id" UUID,
    "action" VARCHAR(50) NOT NULL,
    "old_values" JSONB,
    "new_values" JSONB,
    "ip_address" VARCHAR(45),
    "user_agent" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_user_id" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_family_id" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "idx_refresh_tokens_expires_at" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "idx_accounts_user_id" ON "accounts"("user_id");

-- CreateIndex
CREATE INDEX "idx_credit_cards_user_id" ON "credit_cards"("user_id");

-- CreateIndex
CREATE INDEX "idx_credit_cards_account_id" ON "credit_cards"("account_id");

-- CreateIndex
CREATE INDEX "idx_credit_card_statements_user_id" ON "credit_card_statements"("user_id");

-- CreateIndex
CREATE INDEX "idx_credit_card_statements_user_status_due" ON "credit_card_statements"("user_id", "status", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "uq_credit_card_statements_card_period" ON "credit_card_statements"("credit_card_id", "reference_year", "reference_month");

-- CreateIndex
CREATE INDEX "idx_categories_user_id" ON "categories"("user_id");

-- CreateIndex
CREATE INDEX "idx_categories_system_type" ON "categories"("is_system", "type");

-- CreateIndex
CREATE INDEX "idx_installment_groups_user_id" ON "installment_groups"("user_id");

-- CreateIndex
CREATE INDEX "idx_installment_groups_credit_card_id" ON "installment_groups"("credit_card_id");

-- CreateIndex
CREATE INDEX "idx_recurrence_rules_user_id" ON "recurrence_rules"("user_id");

-- CreateIndex
CREATE INDEX "idx_recurrence_rules_category_id" ON "recurrence_rules"("category_id");

-- CreateIndex
CREATE INDEX "idx_transactions_user_id" ON "transactions"("user_id");

-- CreateIndex
CREATE INDEX "idx_transactions_account_id" ON "transactions"("account_id");

-- CreateIndex
CREATE INDEX "idx_transactions_credit_card_id" ON "transactions"("credit_card_id");

-- CreateIndex
CREATE INDEX "idx_transactions_installment_group_id" ON "transactions"("installment_group_id");

-- CreateIndex
CREATE INDEX "idx_idempotency_keys_expires_at" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "uq_idempotency_keys_user_key" ON "idempotency_keys"("user_id", "key");

-- CreateIndex
CREATE INDEX "idx_audit_logs_user_created" ON "audit_logs"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "idx_audit_logs_entity" ON "audit_logs"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "idx_audit_logs_created_at" ON "audit_logs"("created_at" DESC);

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "accounts" ADD CONSTRAINT "accounts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_cards" ADD CONSTRAINT "credit_cards_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_card_statements" ADD CONSTRAINT "credit_card_statements_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "credit_card_statements" ADD CONSTRAINT "credit_card_statements_credit_card_id_fkey" FOREIGN KEY ("credit_card_id") REFERENCES "credit_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "categories" ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installment_groups" ADD CONSTRAINT "installment_groups_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "installment_groups" ADD CONSTRAINT "installment_groups_credit_card_id_fkey" FOREIGN KEY ("credit_card_id") REFERENCES "credit_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrence_rules" ADD CONSTRAINT "recurrence_rules_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrence_rules" ADD CONSTRAINT "recurrence_rules_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrence_rules" ADD CONSTRAINT "recurrence_rules_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recurrence_rules" ADD CONSTRAINT "recurrence_rules_credit_card_id_fkey" FOREIGN KEY ("credit_card_id") REFERENCES "credit_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_credit_card_id_fkey" FOREIGN KEY ("credit_card_id") REFERENCES "credit_cards"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "credit_card_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_installment_group_id_fkey" FOREIGN KEY ("installment_group_id") REFERENCES "installment_groups"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_recurrence_rule_id_fkey" FOREIGN KEY ("recurrence_rule_id") REFERENCES "recurrence_rules"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ============================================================================
-- Custom Constraints & Partial/Functional Indexes — PostgreSQL 16+
-- Plataforma de Finanças Pessoais (MVP — Fase 1)
-- ============================================================================
-- Aplicar ao final da migration inicial gerada pelo Prisma:
--   1. npx prisma migrate dev --name init --create-only
--   2. Anexar o conteúdo deste arquivo ao final de migration.sql (ou criar uma
--      migration dedicada com --create-only)
--   3. npx prisma migrate dev
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. users
-- ----------------------------------------------------------------------------

-- Unicidade de e-mail case-insensitive apenas para usuários ativos (soft delete)
CREATE UNIQUE INDEX IF NOT EXISTS uq_users_email_active
  ON users (LOWER(email))
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 2. accounts
-- ----------------------------------------------------------------------------

ALTER TABLE accounts
  ADD CONSTRAINT chk_accounts_color_hex
  CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$');

CREATE INDEX IF NOT EXISTS idx_accounts_user_active
  ON accounts (user_id, is_archived)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 3. credit_cards
-- ----------------------------------------------------------------------------

ALTER TABLE credit_cards
  ADD CONSTRAINT chk_credit_cards_closing_day
  CHECK (closing_day BETWEEN 1 AND 31);

ALTER TABLE credit_cards
  ADD CONSTRAINT chk_credit_cards_due_day
  CHECK (due_day BETWEEN 1 AND 31);

ALTER TABLE credit_cards
  ADD CONSTRAINT chk_credit_cards_limit_positive
  CHECK (credit_limit_cents IS NULL OR credit_limit_cents > 0);

ALTER TABLE credit_cards
  ADD CONSTRAINT chk_credit_cards_last_four_digits
  CHECK (last_four_digits IS NULL OR last_four_digits ~ '^[0-9]{4}$');

CREATE INDEX IF NOT EXISTS idx_credit_cards_user_active
  ON credit_cards (user_id, is_archived)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 4. credit_card_statements
-- ----------------------------------------------------------------------------

ALTER TABLE credit_card_statements
  ADD CONSTRAINT chk_credit_card_statements_reference_month
  CHECK (reference_month BETWEEN 1 AND 12);

ALTER TABLE credit_card_statements
  ADD CONSTRAINT chk_credit_card_statements_reference_year
  CHECK (reference_year BETWEEN 2000 AND 2100);

ALTER TABLE credit_card_statements
  ADD CONSTRAINT chk_credit_card_statements_due_after_closing
  CHECK (due_on >= closing_on);

-- ----------------------------------------------------------------------------
-- 5. categories
-- ----------------------------------------------------------------------------

-- Categoria de sistema nunca possui user_id; categoria customizada sempre possui user_id
ALTER TABLE categories
  ADD CONSTRAINT chk_categories_ownership
  CHECK (
    (is_system = true AND user_id IS NULL)
    OR (is_system = false AND user_id IS NOT NULL)
  );

ALTER TABLE categories
  ADD CONSTRAINT chk_categories_color_hex
  CHECK (color IS NULL OR color ~ '^#[0-9A-Fa-f]{6}$');

-- Evita duplicação case-insensitive entre categorias ativas do sistema
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_system_name_active
  ON categories (LOWER(name))
  WHERE is_system = true AND deleted_at IS NULL;

-- Evita duplicação case-insensitive entre categorias ativas de um mesmo usuário
CREATE UNIQUE INDEX IF NOT EXISTS uq_categories_user_name_active
  ON categories (user_id, LOWER(name))
  WHERE is_system = false AND deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 6. installment_groups
-- ----------------------------------------------------------------------------

ALTER TABLE installment_groups
  ADD CONSTRAINT chk_installment_groups_total_amount_positive
  CHECK (total_amount_cents > 0);

ALTER TABLE installment_groups
  ADD CONSTRAINT chk_installment_groups_total_installments
  CHECK (total_installments BETWEEN 2 AND 120);

ALTER TABLE installment_groups
  ADD CONSTRAINT chk_installment_groups_currency_format
  CHECK (currency ~ '^[A-Z]{3}$');

-- ----------------------------------------------------------------------------
-- 7. recurrence_rules
-- ----------------------------------------------------------------------------

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_interval_positive
  CHECK (interval_value >= 1);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_default_amount_positive
  CHECK (default_amount_cents IS NULL OR default_amount_cents > 0);

-- Se o valor é indefinido, default_amount_cents deve permanecer NULL
ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_undefined_amount_null
  CHECK (is_amount_undefined = false OR default_amount_cents IS NULL);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_custom_requires_unit
  CHECK (frequency <> 'CUSTOM' OR interval_unit IS NOT NULL);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_end_after_start
  CHECK (end_on IS NULL OR end_on >= start_on);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_day_of_month
  CHECK (day_of_month IS NULL OR day_of_month BETWEEN 1 AND 31);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_credit_requires_card
  CHECK (payment_method <> 'CREDIT' OR credit_card_id IS NOT NULL);

ALTER TABLE recurrence_rules
  ADD CONSTRAINT chk_recurrence_rules_currency_format
  CHECK (currency ~ '^[A-Z]{3}$');

CREATE INDEX IF NOT EXISTS idx_recurrence_rules_active_schedule
  ON recurrence_rules (user_id, is_active, start_on)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 8. transactions
-- ----------------------------------------------------------------------------

-- Valor monetário nunca pode ser zero ou negativo (NULL permitido apenas se não CONFIRMED)
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_amount_positive
  CHECK (amount_cents IS NULL OR amount_cents > 0);

-- Transação confirmada SEMPRE exige valor monetário positivo
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_confirmed_requires_amount
  CHECK (status <> 'CONFIRMED' OR (amount_cents IS NOT NULL AND amount_cents > 0));

-- Consistência total dos campos de parcelamento
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_installment_consistency
  CHECK (
    (
      installment_group_id IS NULL
      AND installment_number IS NULL
      AND total_installments IS NULL
    )
    OR (
      installment_group_id IS NOT NULL
      AND installment_number IS NOT NULL
      AND total_installments IS NOT NULL
      AND installment_number >= 1
      AND total_installments >= 2
      AND installment_number <= total_installments
    )
  );

-- Consistência de cartão de crédito e fatura
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_statement_requires_card
  CHECK (statement_id IS NULL OR credit_card_id IS NOT NULL);

ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_credit_requires_card
  CHECK (payment_method <> 'CREDIT' OR credit_card_id IS NOT NULL);

-- Ocorrência de recorrência exige data da ocorrência para garantir idempotência
ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_recurrence_occurrence_required
  CHECK (recurrence_rule_id IS NULL OR recurrence_occurrence_on IS NOT NULL);

ALTER TABLE transactions
  ADD CONSTRAINT chk_transactions_currency_format
  CHECK (currency ~ '^[A-Z]{3}$');

-- Idempotência na materialização de recorrências (impede duplicatas ativas)
CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_recurrence_occurrence
  ON transactions (recurrence_rule_id, recurrence_occurrence_on)
  WHERE recurrence_rule_id IS NOT NULL AND deleted_at IS NULL;

-- Impede parcelas duplicadas com o mesmo número dentro do mesmo grupo ativo
CREATE UNIQUE INDEX IF NOT EXISTS uq_transactions_installment_number
  ON transactions (installment_group_id, installment_number)
  WHERE installment_group_id IS NOT NULL AND deleted_at IS NULL;

-- Índices compostos parciais de alta performance para Dashboard (deleted_at IS NULL)
CREATE INDEX IF NOT EXISTS idx_transactions_dashboard_settlement
  ON transactions (user_id, settlement_on, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_dashboard_occurred
  ON transactions (user_id, occurred_on, status)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_dashboard_category
  ON transactions (user_id, category_id, settlement_on)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_transactions_statement_active
  ON transactions (statement_id)
  WHERE statement_id IS NOT NULL AND deleted_at IS NULL;
