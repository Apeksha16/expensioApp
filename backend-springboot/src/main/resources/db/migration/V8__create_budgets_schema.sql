-- =============================================================================
-- Migration: V8__create_budgets_schema.sql
-- Description: Budgets module schema (budgets, budget_carry_forward_log, budget_audit_log)
-- Database: PostgreSQL
-- =============================================================================

CREATE TABLE budgets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    category_id VARCHAR(64) NOT NULL,
    icon_id VARCHAR(50) NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    source VARCHAR(16) NOT NULL CHECK (source IN ('INCOME', 'CASH')),
    month INT NOT NULL CHECK (month BETWEEN 1 AND 12),
    year INT NOT NULL CHECK (year BETWEEN 2000 AND 2100),
    carry_forward BOOLEAN NOT NULL DEFAULT FALSE,
    original_budget_id UUID NULL REFERENCES budgets(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_budgets_user_category_source_period
    ON budgets (user_id, LOWER(category_id), source, year, month);
CREATE INDEX idx_budgets_user_period
    ON budgets (user_id, year, month);
CREATE INDEX idx_budgets_carry_forward
    ON budgets (year, month, carry_forward)
    WHERE carry_forward = TRUE;

CREATE TABLE budget_carry_forward_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    original_budget_id UUID NOT NULL REFERENCES budgets(id) ON DELETE CASCADE,
    generated_budget_id UUID NULL REFERENCES budgets(id) ON DELETE SET NULL,
    source_month INT NOT NULL CHECK (source_month BETWEEN 1 AND 12),
    source_year INT NOT NULL CHECK (source_year BETWEEN 2000 AND 2100),
    target_month INT NOT NULL CHECK (target_month BETWEEN 1 AND 12),
    target_year INT NOT NULL CHECK (target_year BETWEEN 2000 AND 2100),
    status VARCHAR(32) NOT NULL CHECK (status IN ('CREATED', 'SKIPPED_DUPLICATE', 'SKIPPED_INSUFFICIENT_FUNDS')),
    reason TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_budget_carry_forward_target
    ON budget_carry_forward_log (original_budget_id, target_year, target_month);
CREATE INDEX idx_budget_carry_forward_user
    ON budget_carry_forward_log (user_id, created_at DESC);

CREATE TABLE budget_audit_log (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    action VARCHAR(64) NOT NULL,
    budget_id UUID NULL,
    metadata TEXT NULL,
    correlation_id VARCHAR(64) NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_budget_audit_log_user
    ON budget_audit_log (user_id, created_at DESC);
