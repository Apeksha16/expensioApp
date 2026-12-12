package com.expensio.backend.emis.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

@ConfigurationProperties(prefix = "app.emis")
public class EmisProperties {

    private String defaultCurrency = "INR";
    private String defaultTimezone = "Asia/Kolkata";
    private long minAmountMinor = 100L;
    private long maxAmountMinor = 1_000_000_000_00L;
    private int maxTotalMonths = 360;
    private int mutationsPerMinute = 30;
    private long idempotencyTtlHours = 24L;
    private boolean allowAdvancePayment = true;

    public String getDefaultCurrency() { return defaultCurrency; }
    public void setDefaultCurrency(String defaultCurrency) { this.defaultCurrency = defaultCurrency; }
    public String getDefaultTimezone() { return defaultTimezone; }
    public void setDefaultTimezone(String defaultTimezone) { this.defaultTimezone = defaultTimezone; }
    public long getMinAmountMinor() { return minAmountMinor; }
    public void setMinAmountMinor(long minAmountMinor) { this.minAmountMinor = minAmountMinor; }
    public long getMaxAmountMinor() { return maxAmountMinor; }
    public void setMaxAmountMinor(long maxAmountMinor) { this.maxAmountMinor = maxAmountMinor; }
    public int getMaxTotalMonths() { return maxTotalMonths; }
    public void setMaxTotalMonths(int maxTotalMonths) { this.maxTotalMonths = maxTotalMonths; }
    public int getMutationsPerMinute() { return mutationsPerMinute; }
    public void setMutationsPerMinute(int mutationsPerMinute) { this.mutationsPerMinute = mutationsPerMinute; }
    public long getIdempotencyTtlHours() { return idempotencyTtlHours; }
    public void setIdempotencyTtlHours(long idempotencyTtlHours) { this.idempotencyTtlHours = idempotencyTtlHours; }
    public boolean isAllowAdvancePayment() { return allowAdvancePayment; }
    public void setAllowAdvancePayment(boolean allowAdvancePayment) { this.allowAdvancePayment = allowAdvancePayment; }
}
