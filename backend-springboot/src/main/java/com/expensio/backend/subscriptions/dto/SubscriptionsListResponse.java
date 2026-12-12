package com.expensio.backend.subscriptions.dto;

import java.util.List;

public record SubscriptionsListResponse(
        String currentMonth,
        long monthlyTotalMinor,
        String currency,
        List<SubscriptionItemDto> items
) {
}
