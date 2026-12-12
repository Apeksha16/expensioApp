package com.expensio.backend.subscriptions.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.Size;

public record UpdateSubscriptionRequest(
        @Size(max = 160)
        String title,

        @Min(value = 100, message = "amountMinor must be at least 100 paise (₹1)")
        Long amountMinor,

        @Size(max = 100)
        String category,

        @Size(max = 100)
        String icon,

        @Min(value = 1)
        @Max(value = 31)
        Short billingDay,

        @Size(max = 64)
        String billingTimezone,

        Long version
) {
}
