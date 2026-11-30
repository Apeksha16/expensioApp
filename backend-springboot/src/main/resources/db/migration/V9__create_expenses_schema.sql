CREATE TABLE IF NOT EXISTS expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_user_id UUID NOT NULL REFERENCES users(id),
    name VARCHAR(120) NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    payment_mode VARCHAR(20) NOT NULL CHECK (payment_mode IN ('CASH', 'DEBIT_CARD', 'CREDIT_CARD')),
    category_id VARCHAR(64) NOT NULL,
    expense_date DATE NOT NULL,
    is_split BOOLEAN NOT NULL DEFAULT FALSE,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_expenses_creator_date_active
    ON expenses (creator_user_id, expense_date DESC, created_at DESC, id DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_expenses_user_category_date_active
    ON expenses (creator_user_id, category_id, expense_date)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS expense_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id UUID NOT NULL REFERENCES expenses(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES participants(id),
    share_minor BIGINT NOT NULL CHECK (share_minor >= 0),
    role VARCHAR(20) NOT NULL CHECK (role IN ('CREATOR', 'PARTICIPANT')),
    settlement_status VARCHAR(20) NOT NULL DEFAULT 'UNSETTLED' CHECK (settlement_status IN ('UNSETTLED', 'SETTLED')),
    assigned_budget_id UUID NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE expense_participants
    ADD CONSTRAINT uq_expense_participants_expense_user UNIQUE (expense_id, user_id);

CREATE INDEX IF NOT EXISTS idx_expense_participants_user_expense
    ON expense_participants (user_id, expense_id);

CREATE TABLE IF NOT EXISTS expense_idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    request_hash VARCHAR(64) NOT NULL,
    expense_id UUID NOT NULL REFERENCES expenses(id),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE expense_idempotency_keys
    ADD CONSTRAINT uq_expense_idempotency_user_key UNIQUE (user_id, idempotency_key);

CREATE INDEX IF NOT EXISTS idx_expense_idempotency_expires_at
    ON expense_idempotency_keys (expires_at);

CREATE TABLE IF NOT EXISTS expense_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    expense_id UUID NOT NULL,
    actor_user_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    details_json TEXT,
    correlation_id VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_audit_logs_expense_id
    ON expense_audit_logs (expense_id, created_at DESC);

CREATE TABLE IF NOT EXISTS expense_outbox_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(64) NOT NULL,
    aggregate_id UUID NOT NULL,
    event_type VARCHAR(64) NOT NULL,
    payload_json TEXT NOT NULL,
    status VARCHAR(32) NOT NULL DEFAULT 'PENDING',
    retry_count INT NOT NULL DEFAULT 0,
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_expense_outbox_status_next_attempt
    ON expense_outbox_events (status, next_attempt_at);
