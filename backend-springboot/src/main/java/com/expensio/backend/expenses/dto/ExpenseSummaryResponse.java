package com.expensio.backend.expenses.dto;

public record ExpenseSummaryResponse(
        String month,
        Long totalMinor,
        String currency,
        long expenseCount
) {
}
