package com.expensio.backend.expenses.dto;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.domain.SplitType;

import java.util.List;
import java.util.Map;

public record ExpenseConfigResponse(
        List<PaymentMode> paymentModes,
        Map<PaymentMode, BudgetSource> paymentModeToSource,
        long minAmountMinor,
        long maxAmountMinor,
        String defaultCurrency,
        List<SplitType> splitTypes,
        int defaultPageLimit,
        int maxPageLimit
) {
}
