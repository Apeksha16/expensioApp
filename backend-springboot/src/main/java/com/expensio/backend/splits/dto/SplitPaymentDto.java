package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.SplitPaymentMethod;
import com.expensio.backend.splits.domain.SplitPaymentStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record SplitPaymentDto(
        UUID id,
        UUID groupId,
        UUID payerParticipantId,
        String payerName,
        UUID payeeParticipantId,
        String payeeName,
        long amountMinor,
        String currency,
        SplitPaymentMethod method,
        SplitPaymentStatus status,
        boolean recordedByCreditor,
        boolean guestUnverified,
        UUID reversesPaymentId,
        String proofRef,
        String note,
        LocalDate paymentDate,
        Instant expiresAt,
        Instant createdAt
) {
}
