package com.expensio.backend.subscriptions.dto;

public record SubscriptionPaymentResultDto(
        SubscriptionPaymentDto payment,
        SubscriptionItemDto subscription
) {
}
