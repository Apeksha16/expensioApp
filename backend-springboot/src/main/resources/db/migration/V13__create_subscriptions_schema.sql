CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES users(id),
    title VARCHAR(160) NOT NULL,
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 100),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    category VARCHAR(100) NOT NULL DEFAULT 'Others',
    icon VARCHAR(100),
    billing_day SMALLINT NOT NULL CHECK (billing_day BETWEEN 1 AND 31),
    billing_timezone VARCHAR(64) NOT NULL DEFAULT 'Asia/Kolkata',
    last_paid_month CHAR(7),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_subscriptions_user_active
    ON subscriptions (user_id, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS subscription_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL REFERENCES subscriptions(id),
    user_id UUID NOT NULL REFERENCES users(id),
    billing_month CHAR(7) NOT NULL,
    expense_id UUID NOT NULL UNIQUE REFERENCES expenses(id),
    amount_minor BIGINT NOT NULL CHECK (amount_minor >= 100),
    payment_mode VARCHAR(20) NOT NULL CHECK (payment_mode IN ('CASH', 'DEBIT_CARD', 'CREDIT_CARD')),
    status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED' CHECK (status IN ('CONFIRMED', 'VOIDED')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    voided_at TIMESTAMPTZ NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_subscription_payments_active_month
    ON subscription_payments (subscription_id, billing_month)
    WHERE status = 'CONFIRMED';

CREATE INDEX IF NOT EXISTS idx_subscription_payments_sub_created
    ON subscription_payments (subscription_id, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    operation VARCHAR(32) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    payment_id UUID NOT NULL REFERENCES subscription_payments(id),
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE subscription_idempotency_keys
    ADD CONSTRAINT uq_sub_idempotency_user_op_key UNIQUE (user_id, operation, idempotency_key);

CREATE TABLE IF NOT EXISTS subscription_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subscription_id UUID NOT NULL,
    actor_user_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    details_json TEXT,
    correlation_id VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_audit_logs_sub
    ON subscription_audit_logs (subscription_id, created_at DESC);

CREATE TABLE IF NOT EXISTS subscription_outbox_events (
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
