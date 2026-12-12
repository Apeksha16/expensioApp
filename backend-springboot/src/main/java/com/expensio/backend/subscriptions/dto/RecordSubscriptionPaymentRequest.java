package com.expensio.backend.subscriptions.dto;

import com.expensio.backend.expenses.domain.PaymentMode;
import jakarta.validation.constraints.NotNull;

public record RecordSubscriptionPaymentRequest(
        String billingMonth,

        @NotNull(message = "paymentMethod is required")
        PaymentMode paymentMethod
) {
}
