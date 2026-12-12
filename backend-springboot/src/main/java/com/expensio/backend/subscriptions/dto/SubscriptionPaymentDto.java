package com.expensio.backend.subscriptions.dto;

import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.subscriptions.domain.SubscriptionPaymentStatus;

import java.time.Instant;
import java.util.UUID;

public record SubscriptionPaymentDto(
        UUID id,
        UUID subscriptionId,
        String billingMonth,
        UUID expenseId,
        Long amountMinor,
        PaymentMode paymentMethod,
        SubscriptionPaymentStatus status,
        Instant createdAt,
        Instant voidedAt
) {
}
