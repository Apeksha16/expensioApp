package com.expensio.backend.splits.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.splits")
public class SplitsProperties {

    private String defaultCurrency = "INR";
    private long minAmountMinor = 1L;
    private long maxAmountMinor = 100_000_000_00L;
    private int mutationsPerMinute = 30;
    private long idempotencyTtlHours = 24L;
    private long paymentRequestExpiryHours = 72L;
    private long settlementUndoWindowMinutes = 1440L;

    public String getDefaultCurrency() { return defaultCurrency; }
    public void setDefaultCurrency(String defaultCurrency) { this.defaultCurrency = defaultCurrency; }
    public long getMinAmountMinor() { return minAmountMinor; }
    public void setMinAmountMinor(long minAmountMinor) { this.minAmountMinor = minAmountMinor; }
    public long getMaxAmountMinor() { return maxAmountMinor; }
    public void setMaxAmountMinor(long maxAmountMinor) { this.maxAmountMinor = maxAmountMinor; }
    public int getMutationsPerMinute() { return mutationsPerMinute; }
    public void setMutationsPerMinute(int mutationsPerMinute) { this.mutationsPerMinute = mutationsPerMinute; }
    public long getIdempotencyTtlHours() { return idempotencyTtlHours; }
    public void setIdempotencyTtlHours(long idempotencyTtlHours) { this.idempotencyTtlHours = idempotencyTtlHours; }
    public long getPaymentRequestExpiryHours() { return paymentRequestExpiryHours; }
    public void setPaymentRequestExpiryHours(long paymentRequestExpiryHours) { this.paymentRequestExpiryHours = paymentRequestExpiryHours; }
    public long getSettlementUndoWindowMinutes() { return settlementUndoWindowMinutes; }
    public void setSettlementUndoWindowMinutes(long settlementUndoWindowMinutes) { this.settlementUndoWindowMinutes = settlementUndoWindowMinutes; }
}
