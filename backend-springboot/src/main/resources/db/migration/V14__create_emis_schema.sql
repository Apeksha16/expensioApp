CREATE TABLE IF NOT EXISTS emi_plans (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    title VARCHAR(50) NOT NULL,
    category VARCHAR(64) NOT NULL DEFAULT 'General',
    icon VARCHAR(64),
    lender_label VARCHAR(100),
    notes VARCHAR(300),
    monthly_amount_minor BIGINT NOT NULL CHECK (monthly_amount_minor >= 100),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    due_day SMALLINT NOT NULL CHECK (due_day BETWEEN 1 AND 31),
    total_months INT NOT NULL CHECK (total_months >= 1),
    first_installment_month CHAR(7) NOT NULL,
    last_installment_month CHAR(7) NOT NULL,
    timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'COMPLETED', 'ARCHIVED', 'DELETED')),
    historical_paid_count INT NOT NULL DEFAULT 0 CHECK (historical_paid_count >= 0),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at TIMESTAMPTZ NULL,
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_emi_plans_user_status
    ON emi_plans (user_id, status, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS emi_installments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emi_id UUID NOT NULL REFERENCES emi_plans(id) ON DELETE CASCADE,
    sequence_number INT NOT NULL CHECK (sequence_number >= 1),
    installment_month CHAR(7) NOT NULL,
    due_date DATE NOT NULL,
    expected_amount_minor BIGINT NOT NULL CHECK (expected_amount_minor >= 100),
    historical_paid BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE emi_installments
    ADD CONSTRAINT uq_emi_installments_month UNIQUE (emi_id, installment_month);

ALTER TABLE emi_installments
    ADD CONSTRAINT uq_emi_installments_sequence UNIQUE (emi_id, sequence_number);

CREATE INDEX IF NOT EXISTS idx_emi_installments_due_date
    ON emi_installments (due_date, emi_id);

CREATE TABLE IF NOT EXISTS emi_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emi_id UUID NOT NULL REFERENCES emi_plans(id),
    installment_id UUID NOT NULL REFERENCES emi_installments(id),
    user_id UUID NOT NULL REFERENCES users(id),
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 100),
    payment_method VARCHAR(20) NOT NULL CHECK (payment_method IN ('UPI', 'CASH', 'BANK_TRANSFER', 'DEBIT_CARD', 'CREDIT_CARD', 'OTHER')),
    paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    note VARCHAR(300),
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'REVERSED')),
    reversed_at TIMESTAMPTZ NULL,
    reversal_reason VARCHAR(300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_emi_payments_active_installment
    ON emi_payments (installment_id)
    WHERE status = 'CONFIRMED';

CREATE INDEX IF NOT EXISTS idx_emi_payments_emi_created
    ON emi_payments (emi_id, created_at DESC);

CREATE TABLE IF NOT EXISTS emi_idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    operation VARCHAR(32) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    payment_id UUID NOT NULL REFERENCES emi_payments(id),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE emi_idempotency_keys
    ADD CONSTRAINT uq_emi_idempotency_user_op_key UNIQUE (user_id, operation, idempotency_key);

CREATE TABLE IF NOT EXISTS emi_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emi_id UUID NOT NULL,
    actor_user_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    details_json TEXT,
    correlation_id VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_emi_audit_logs_emi
    ON emi_audit_logs (emi_id, created_at DESC);

CREATE TABLE IF NOT EXISTS emi_outbox_events (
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
