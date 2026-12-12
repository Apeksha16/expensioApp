package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.SplitPaymentMethod;
import com.expensio.backend.splits.domain.SplitPaymentStatus;

import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public record FriendHistoryItemDto(
        UUID id,
        FriendHistoryItemType itemType,
        String title,
        long totalMinor,
        String currency,
        long yourShareMinor,
        long friendShareMinor,
        long netImpactMinor,
        UUID payerParticipantId,
        String payerName,
        UUID groupId,
        String groupName,
        String category,
        SplitPaymentMethod method,
        SplitPaymentStatus paymentStatus,
        String note,
        LocalDate occurredDate,
        Instant occurredAt,
        boolean canUndo
) {
}
