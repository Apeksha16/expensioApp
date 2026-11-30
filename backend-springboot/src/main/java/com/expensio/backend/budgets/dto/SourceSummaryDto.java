package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.BudgetSource;

public record SourceSummaryDto(
        BudgetSource source,
        boolean configured,
        long totalAvailableMinor,
        long allocatedMinor,
        long spentOnBudgetsMinor,
        long unallocatedExpensesMinor,
        long unallocatedAmountMinor,
        String currency
) {
}
