package com.expensio.backend.expenses.dto;

import com.expensio.backend.budgets.domain.BudgetSource;

public record ExpenseCategoryDto(
        String categoryId,
        String name,
        String iconId,
        BudgetSource source,
        boolean systemManaged
) {
}
