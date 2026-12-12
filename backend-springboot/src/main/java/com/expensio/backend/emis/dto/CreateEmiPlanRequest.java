package com.expensio.backend.emis.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateEmiPlanRequest(
        @NotBlank(message = "title is required")
        @Size(max = 50, message = "title must not exceed 50 characters")
        String title,

        @Size(max = 64)
        String category,

        @Size(max = 64)
        String icon,

        @Size(max = 100)
        String lenderLabel,

        @Size(max = 300)
        String notes,

        @NotNull(message = "monthlyAmountMinor is required")
        @Min(value = 100, message = "monthlyAmountMinor must be at least 100 paise (₹1)")
        Long monthlyAmountMinor,

        @NotNull(message = "dueDay is required")
        @Min(value = 1, message = "dueDay must be between 1 and 31")
        @Max(value = 31, message = "dueDay must be between 1 and 31")
        Short dueDay,

        @NotNull(message = "totalMonths is required")
        @Min(value = 1, message = "totalMonths must be at least 1")
        @Max(value = 360, message = "totalMonths must not exceed 360")
        Integer totalMonths,

        @NotBlank(message = "firstInstallmentMonth is required (YYYY-MM)")
        String firstInstallmentMonth,

        @Size(max = 64)
        String timezone,

        @Min(value = 0)
        Integer historicalPaidCount
) {
}
