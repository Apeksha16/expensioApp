package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.BudgetSource;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

public record CreateBudgetRequest(
        @NotBlank(message = "name is required")
        @Size(max = 100, message = "name must not exceed 100 characters")
        String name,

        @Size(max = 64, message = "categoryId must not exceed 64 characters")
        String categoryId,

        String iconId,

        @NotNull(message = "amountMinor is required")
        @Positive(message = "amountMinor must be greater than 0")
        Long amountMinor,

        @NotNull(message = "source is required")
        BudgetSource source,

        @NotNull(message = "month is required")
        @Min(value = 1, message = "month must be between 1 and 12")
        @Max(value = 12, message = "month must be between 1 and 12")
        Integer month,

        @NotNull(message = "year is required")
        @Min(value = 2000, message = "year must be between 2000 and 2100")
        @Max(value = 2100, message = "year must be between 2000 and 2100")
        Integer year,

        Boolean carryForward
) {
}
