package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.BudgetSource;

import java.time.LocalDate;
import java.util.UUID;

public record UnallocatedExpenseDto(
        UUID expenseId,
        String name,
        String categoryId,
        long amountMinor,
        BudgetSource source,
        LocalDate expenseDate
) {
}
