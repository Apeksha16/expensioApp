package com.expensio.backend.subscriptions.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateSubscriptionRequest(
        @NotBlank(message = "title is required")
        @Size(max = 160, message = "title must not exceed 160 characters")
        String title,

        @NotNull(message = "amountMinor is required")
        @Min(value = 100, message = "amountMinor must be at least 100 paise (₹1)")
        Long amountMinor,

        @Size(max = 100)
        String category,

        @Size(max = 100)
        String icon,

        @NotNull(message = "billingDay is required")
        @Min(value = 1, message = "billingDay must be between 1 and 31")
        @Max(value = 31, message = "billingDay must be between 1 and 31")
        Short billingDay,

        @Size(max = 64)
        String billingTimezone
) {
}
