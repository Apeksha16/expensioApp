package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.BudgetSource;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record UpdateBudgetRequest(
        @Size(max = 100, message = "name must not exceed 100 characters")
        String name,

        @Size(max = 64, message = "categoryId must not exceed 64 characters")
        String categoryId,

        String iconId,

        @Positive(message = "amountMinor must be greater than 0")
        Long amountMinor,

        BudgetSource source,

        Boolean carryForward
) {
}
