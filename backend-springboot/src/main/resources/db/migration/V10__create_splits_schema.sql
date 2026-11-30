CREATE TABLE IF NOT EXISTS split_groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) NOT NULL,
    description VARCHAR(300),
    created_by_user_id UUID NOT NULL REFERENCES users(id),
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    archived_at TIMESTAMPTZ NULL
);

CREATE INDEX IF NOT EXISTS idx_split_groups_creator
    ON split_groups (created_by_user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS split_group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES split_groups(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES participants(id),
    role VARCHAR(20) NOT NULL DEFAULT 'MEMBER' CHECK (role IN ('ADMIN', 'MEMBER')),
    joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    left_at TIMESTAMPTZ NULL
);

ALTER TABLE split_group_members
    ADD CONSTRAINT uq_split_group_members_group_participant UNIQUE (group_id, participant_id);

CREATE INDEX IF NOT EXISTS idx_split_group_members_participant
    ON split_group_members (participant_id, group_id);

CREATE TABLE IF NOT EXISTS split_expenses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NULL REFERENCES split_groups(id),
    creator_user_id UUID NOT NULL REFERENCES users(id),
    payer_participant_id UUID NOT NULL REFERENCES participants(id),
    title VARCHAR(120) NOT NULL,
    total_minor BIGINT NOT NULL CHECK (total_minor > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    split_method VARCHAR(20) NOT NULL CHECK (split_method IN ('EQUAL', 'EXACT_AMOUNT', 'PERCENTAGE', 'SHARES')),
    expense_date DATE NOT NULL,
    category VARCHAR(64),
    note VARCHAR(500),
    receipt_ref VARCHAR(255),
    linked_expense_id UUID NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'VOIDED')),
    replaces_expense_id UUID NULL,
    version BIGINT NOT NULL DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_split_expenses_group_date
    ON split_expenses (group_id, expense_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_split_expenses_creator_date
    ON split_expenses (creator_user_id, expense_date DESC);

CREATE TABLE IF NOT EXISTS split_shares (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    split_expense_id UUID NOT NULL REFERENCES split_expenses(id) ON DELETE CASCADE,
    participant_id UUID NOT NULL REFERENCES participants(id),
    share_minor BIGINT NOT NULL CHECK (share_minor >= 0),
    percentage_bps INT NULL,
    weight INT NULL,
    review_status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (review_status IN ('PENDING', 'ACKNOWLEDGED', 'FLAGGED')),
    flag_reason VARCHAR(300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE split_shares
    ADD CONSTRAINT uq_split_shares_expense_participant UNIQUE (split_expense_id, participant_id);

CREATE INDEX IF NOT EXISTS idx_split_shares_participant
    ON split_shares (participant_id, split_expense_id);

CREATE TABLE IF NOT EXISTS split_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NULL REFERENCES split_groups(id),
    payer_participant_id UUID NOT NULL REFERENCES participants(id),
    payee_participant_id UUID NOT NULL REFERENCES participants(id),
    amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
    currency VARCHAR(3) NOT NULL DEFAULT 'INR',
    method VARCHAR(20) NOT NULL CHECK (method IN ('UPI', 'CASH', 'BANK_TRANSFER', 'OTHER')),
    status VARCHAR(20) NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'CONFIRMED', 'DISPUTED', 'CANCELLED', 'EXPIRED', 'FORGIVEN', 'REVERSED')),
    recorded_by_creditor BOOLEAN NOT NULL DEFAULT FALSE,
    guest_unverified BOOLEAN NOT NULL DEFAULT FALSE,
    reverses_payment_id UUID NULL REFERENCES split_payments(id),
    proof_ref VARCHAR(255),
    note VARCHAR(300),
    expires_at TIMESTAMPTZ NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CHECK (payer_participant_id <> payee_participant_id)
);

CREATE INDEX IF NOT EXISTS idx_split_payments_parties_status
    ON split_payments (payer_participant_id, payee_participant_id, status);

CREATE INDEX IF NOT EXISTS idx_split_payments_group_status
    ON split_payments (group_id, status);

CREATE TABLE IF NOT EXISTS split_idempotency_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    idempotency_key VARCHAR(128) NOT NULL,
    user_id UUID NOT NULL REFERENCES users(id),
    operation VARCHAR(32) NOT NULL,
    request_hash VARCHAR(64) NOT NULL,
    resource_id UUID NOT NULL,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE split_idempotency_keys
    ADD CONSTRAINT uq_split_idempotency_user_op_key UNIQUE (user_id, operation, idempotency_key);

CREATE TABLE IF NOT EXISTS split_audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    aggregate_type VARCHAR(32) NOT NULL,
    aggregate_id UUID NOT NULL,
    actor_user_id UUID NOT NULL,
    action VARCHAR(64) NOT NULL,
    details_json TEXT,
    correlation_id VARCHAR(64),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_split_audit_logs_created
    ON split_audit_logs (created_at DESC);

CREATE TABLE IF NOT EXISTS split_outbox_events (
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

CREATE INDEX IF NOT EXISTS idx_split_outbox_status_next_attempt
    ON split_outbox_events (status, next_attempt_at);
