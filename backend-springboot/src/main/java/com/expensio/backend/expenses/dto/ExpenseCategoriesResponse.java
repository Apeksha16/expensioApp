package com.expensio.backend.expenses.dto;

import java.util.List;

public record ExpenseCategoriesResponse(
        String month,
        List<ExpenseCategoryDto> categories
) {
}
