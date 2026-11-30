package com.expensio.backend.budgets.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

public record CarryForwardRequest(
        @Min(value = 1, message = "month must be between 1 and 12")
        @Max(value = 12, message = "month must be between 1 and 12")
        Integer month,

        @Min(value = 2000, message = "year must be between 2000 and 2100")
        @Max(value = 2100, message = "year must be between 2000 and 2100")
        Integer year
) {
}
