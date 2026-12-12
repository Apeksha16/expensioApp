ALTER TABLE subscriptions
    ALTER COLUMN last_paid_month TYPE VARCHAR(7);

ALTER TABLE subscription_payments
    ALTER COLUMN billing_month TYPE VARCHAR(7);

ALTER TABLE emi_plans
    ALTER COLUMN first_installment_month TYPE VARCHAR(7),
    ALTER COLUMN last_installment_month TYPE VARCHAR(7);

ALTER TABLE emi_installments
    ALTER COLUMN installment_month TYPE VARCHAR(7);
