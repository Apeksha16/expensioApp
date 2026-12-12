ALTER TABLE split_payments
    ADD COLUMN IF NOT EXISTS payment_date DATE;
