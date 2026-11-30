package com.expensio.backend.expenses.config;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.expenses.domain.PaymentMode;
import org.springframework.boot.context.properties.ConfigurationProperties;

import java.util.EnumMap;
import java.util.Map;

@ConfigurationProperties(prefix = "app.expenses")
public class ExpensesProperties {

    private long minAmountMinor = 1L;
    private long maxAmountMinor = 100_000_000_00L;
    private String defaultCurrency = "INR";
    private int defaultPageLimit = 20;
    private int maxPageLimit = 50;
    private int mutationsPerMinute = 30;
    private long idempotencyTtlHours = 24L;
    private Map<PaymentMode, BudgetSource> paymentModeToSource = defaultSourceMapping();

    private static Map<PaymentMode, BudgetSource> defaultSourceMapping() {
        Map<PaymentMode, BudgetSource> map = new EnumMap<>(PaymentMode.class);
        map.put(PaymentMode.CASH, BudgetSource.CASH);
        map.put(PaymentMode.DEBIT_CARD, BudgetSource.INCOME);
        map.put(PaymentMode.CREDIT_CARD, BudgetSource.INCOME);
        return map;
    }

    public BudgetSource resolveBudgetSource(PaymentMode mode) {
        if (mode == null) {
            return BudgetSource.INCOME;
        }
        BudgetSource mapped = paymentModeToSource != null ? paymentModeToSource.get(mode) : null;
        if (mapped != null) {
            return mapped;
        }
        return mode == PaymentMode.CASH ? BudgetSource.CASH : BudgetSource.INCOME;
    }

    public long getMinAmountMinor() {
        return minAmountMinor;
    }

    public void setMinAmountMinor(long minAmountMinor) {
        this.minAmountMinor = minAmountMinor;
    }

    public long getMaxAmountMinor() {
        return maxAmountMinor;
    }

    public void setMaxAmountMinor(long maxAmountMinor) {
        this.maxAmountMinor = maxAmountMinor;
    }

    public String getDefaultCurrency() {
        return defaultCurrency;
    }

    public void setDefaultCurrency(String defaultCurrency) {
        this.defaultCurrency = defaultCurrency;
    }

    public int getDefaultPageLimit() {
        return defaultPageLimit;
    }

    public void setDefaultPageLimit(int defaultPageLimit) {
        this.defaultPageLimit = defaultPageLimit;
    }

    public int getMaxPageLimit() {
        return maxPageLimit;
    }

    public void setMaxPageLimit(int maxPageLimit) {
        this.maxPageLimit = maxPageLimit;
    }

    public int getMutationsPerMinute() {
        return mutationsPerMinute;
    }

    public void setMutationsPerMinute(int mutationsPerMinute) {
        this.mutationsPerMinute = mutationsPerMinute;
    }

    public long getIdempotencyTtlHours() {
        return idempotencyTtlHours;
    }

    public void setIdempotencyTtlHours(long idempotencyTtlHours) {
        this.idempotencyTtlHours = idempotencyTtlHours;
    }

    public Map<PaymentMode, BudgetSource> getPaymentModeToSource() {
        return paymentModeToSource;
    }

    public void setPaymentModeToSource(Map<PaymentMode, BudgetSource> paymentModeToSource) {
        if (paymentModeToSource != null && !paymentModeToSource.isEmpty()) {
            this.paymentModeToSource = new EnumMap<>(paymentModeToSource);
        }
    }
}
