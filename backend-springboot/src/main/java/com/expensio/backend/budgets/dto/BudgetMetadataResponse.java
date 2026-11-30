package com.expensio.backend.budgets.dto;

import java.util.List;

public record BudgetMetadataResponse(
        List<BudgetCategoryDto> categories,
        List<String> iconAllowlist,
        List<String> reservedCategories,
        String defaultIconId
) {
}
