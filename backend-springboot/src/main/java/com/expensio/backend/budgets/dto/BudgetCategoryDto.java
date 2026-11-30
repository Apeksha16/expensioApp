package com.expensio.backend.budgets.dto;

public record BudgetCategoryDto(
        String categoryId,
        String name,
        String defaultIconId
) {
}
