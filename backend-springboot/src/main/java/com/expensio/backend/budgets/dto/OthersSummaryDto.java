package com.expensio.backend.budgets.dto;

public record OthersSummaryDto(
        String categoryId,
        String name,
        String iconId,
        long incomeUnallocatedExpensesMinor,
        long cashUnallocatedExpensesMinor,
        long totalUnallocatedExpensesMinor,
        String currency
) {
}
