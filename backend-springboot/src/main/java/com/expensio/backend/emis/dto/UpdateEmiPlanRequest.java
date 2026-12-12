package com.expensio.backend.emis.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record UpdateEmiPlanRequest(
        @Size(max = 50)
        String title,

        @Size(max = 64)
        String category,

        @Size(max = 64)
        String icon,

        @Size(max = 100)
        String lenderLabel,

        @Size(max = 300)
        String notes,

        @Min(value = 100)
        Long monthlyAmountMinor,

        @Min(value = 1)
        @Max(value = 31)
        Short dueDay,

        @Min(value = 1)
        @Max(value = 360)
        Integer totalMonths,

        Long version
) {
}
