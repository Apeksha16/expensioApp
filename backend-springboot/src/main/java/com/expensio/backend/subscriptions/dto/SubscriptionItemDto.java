package com.expensio.backend.subscriptions.dto;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record SubscriptionItemDto(
        UUID id,
        String title,
        Long amountMinor,
        String currency,
        String category,
        String icon,
        short billingDay,
        String billingTimezone,
        String currentMonth,
        String currentMonthStatus,
        LocalDate effectiveDueDate,
        LocalDate nextBillingDate,
        String lastPaidMonth,
        Long version,
        Instant createdAt,
        Instant updatedAt
) {
}
