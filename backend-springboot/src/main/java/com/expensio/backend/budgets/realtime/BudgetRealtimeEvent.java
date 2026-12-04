package com.expensio.backend.budgets.realtime;

import java.time.Instant;
import java.util.UUID;

public record BudgetRealtimeEvent(
        UUID eventId,
        String type,
        int month,
        int year,
        Instant occurredAt
) {
}
