package com.expensio.backend.emis.dto;

import com.expensio.backend.emis.domain.EmiPaymentMethod;
import com.expensio.backend.emis.domain.EmiPaymentStatus;

import java.time.Instant;
import java.util.UUID;

public record EmiPaymentDto(
        UUID id,
        UUID emiId,
        UUID installmentId,
        Long amountMinor,
        EmiPaymentMethod paymentMethod,
        Instant paidAt,
        String note,
        EmiPaymentStatus status,
        Instant reversedAt,
        String reversalReason
) {
}
