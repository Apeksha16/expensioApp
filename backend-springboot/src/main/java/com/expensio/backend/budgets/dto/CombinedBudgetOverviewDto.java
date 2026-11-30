package com.expensio.backend.budgets.dto;

public record CombinedBudgetOverviewDto(
        long totalAvailableMinor,
        long totalAllocatedMinor,
        long totalSpentOnBudgetsMinor,
        long totalUnallocatedExpensesMinor,
        long totalUnallocatedAmountMinor,
        String currency
) {
}
