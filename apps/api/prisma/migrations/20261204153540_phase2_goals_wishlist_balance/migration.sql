-- CreateEnum
CREATE TYPE "goal_type" AS ENUM ('MONTHLY_SAVINGS', 'MONTHLY_SPENDING_CAP', 'LONG_TERM_SAVINGS');

-- CreateEnum
CREATE TYPE "goal_status" AS ENUM ('ACTIVE', 'COMPLETED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "wishlist_priority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "wishlist_status" AS ENUM ('WANTING', 'PURCHASED', 'DISCARDED');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "initial_balance_cents" BIGINT,
ADD COLUMN     "initial_balance_on" DATE;

-- CreateTable
CREATE TABLE "financial_goals" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" "goal_type" NOT NULL,
    "status" "goal_status" NOT NULL DEFAULT 'ACTIVE',
    "name" VARCHAR(120) NOT NULL,
    "target_amount_cents" BIGINT NOT NULL,
    "current_amount_cents" BIGINT NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "reference_year" SMALLINT,
    "reference_month" SMALLINT,
    "target_on" DATE,
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "financial_goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "wishlist_items" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "price_cents" BIGINT NOT NULL,
    "planned_installments" SMALLINT NOT NULL DEFAULT 1,
    "currency" CHAR(3) NOT NULL DEFAULT 'BRL',
    "priority" "wishlist_priority" NOT NULL DEFAULT 'MEDIUM',
    "status" "wishlist_status" NOT NULL DEFAULT 'WANTING',
    "target_month" CHAR(7),
    "url" TEXT,
    "notes" TEXT,
    "purchased_at" TIMESTAMPTZ(6),
    "purchased_transaction_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "wishlist_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "idx_financial_goals_user_id" ON "financial_goals"("user_id");

-- CreateIndex
CREATE INDEX "idx_wishlist_items_user_id" ON "wishlist_items"("user_id");

-- CreateIndex
CREATE INDEX "idx_wishlist_items_purchased_tx" ON "wishlist_items"("purchased_transaction_id");

-- CreateIndex
CREATE INDEX "idx_credit_card_statements_user_due_on" ON "credit_card_statements"("user_id", "due_on");

-- CreateIndex
CREATE INDEX "idx_credit_card_statements_user_closing_on" ON "credit_card_statements"("user_id", "closing_on");

-- AddForeignKey
ALTER TABLE "financial_goals" ADD CONSTRAINT "financial_goals_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "wishlist_items" ADD CONSTRAINT "wishlist_items_purchased_transaction_id_fkey" FOREIGN KEY ("purchased_transaction_id") REFERENCES "transactions"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- Custom Constraints & Partial Indexes — Fase 2 / Onda 3 (PostgreSQL 16+)
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. users (Patrimônio / Saldo Inicial)
-- ----------------------------------------------------------------------------

ALTER TABLE "users"
  ADD CONSTRAINT chk_users_initial_balance_pair
  CHECK (
    (initial_balance_cents IS NULL AND initial_balance_on IS NULL)
    OR (initial_balance_cents IS NOT NULL AND initial_balance_on IS NOT NULL)
  );

-- ----------------------------------------------------------------------------
-- 2. financial_goals
-- ----------------------------------------------------------------------------

ALTER TABLE "financial_goals"
  ADD CONSTRAINT chk_financial_goals_target_positive
  CHECK (target_amount_cents > 0);

ALTER TABLE "financial_goals"
  ADD CONSTRAINT chk_financial_goals_current_non_negative
  CHECK (current_amount_cents >= 0);

ALTER TABLE "financial_goals"
  ADD CONSTRAINT chk_financial_goals_currency_format
  CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE "financial_goals"
  ADD CONSTRAINT chk_financial_goals_period_consistency
  CHECK (
    (reference_year IS NULL AND reference_month IS NULL)
    OR (
      reference_year IS NOT NULL
      AND reference_month IS NOT NULL
      AND reference_year BETWEEN 2000 AND 2100
      AND reference_month BETWEEN 1 AND 12
    )
  );

ALTER TABLE "financial_goals"
  ADD CONSTRAINT chk_financial_goals_type_fields
  CHECK (
    (
      type = 'LONG_TERM_SAVINGS'
      AND target_on IS NOT NULL
      AND reference_year IS NULL
      AND reference_month IS NULL
    )
    OR (
      type IN ('MONTHLY_SAVINGS', 'MONTHLY_SPENDING_CAP')
      AND target_on IS NULL
    )
  );

-- No máximo 1 meta mensal padrão ativa por tipo e usuário
CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_goals_monthly_default_active
  ON financial_goals (user_id, type)
  WHERE type IN ('MONTHLY_SAVINGS', 'MONTHLY_SPENDING_CAP')
    AND reference_year IS NULL
    AND status = 'ACTIVE'
    AND deleted_at IS NULL;

-- No máximo 1 override mensal ativo por tipo, ano/mês e usuário
CREATE UNIQUE INDEX IF NOT EXISTS uq_financial_goals_monthly_period_active
  ON financial_goals (user_id, type, reference_year, reference_month)
  WHERE reference_year IS NOT NULL
    AND status = 'ACTIVE'
    AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_financial_goals_user_active
  ON financial_goals (user_id, type, status)
  WHERE deleted_at IS NULL;

-- ----------------------------------------------------------------------------
-- 3. wishlist_items
-- ----------------------------------------------------------------------------

ALTER TABLE "wishlist_items"
  ADD CONSTRAINT chk_wishlist_items_price_positive
  CHECK (price_cents > 0);

ALTER TABLE "wishlist_items"
  ADD CONSTRAINT chk_wishlist_items_planned_installments
  CHECK (planned_installments BETWEEN 1 AND 120);

ALTER TABLE "wishlist_items"
  ADD CONSTRAINT chk_wishlist_items_currency_format
  CHECK (currency ~ '^[A-Z]{3}$');

ALTER TABLE "wishlist_items"
  ADD CONSTRAINT chk_wishlist_items_target_month_format
  CHECK (target_month IS NULL OR target_month ~ '^2[0-9]{3}-(0[1-9]|1[0-2])$');

ALTER TABLE "wishlist_items"
  ADD CONSTRAINT chk_wishlist_items_purchased_at
  CHECK (status = 'PURCHASED' OR purchased_at IS NULL);

CREATE INDEX IF NOT EXISTS idx_wishlist_items_user_status
  ON wishlist_items (user_id, status, priority)
  WHERE deleted_at IS NULL;
