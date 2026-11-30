package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.SplitExpenseStatus;
import com.expensio.backend.splits.domain.SplitMethod;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record SplitExpenseDto(
        UUID id,
        UUID groupId,
        UUID creatorUserId,
        UUID payerParticipantId,
        String payerName,
        String title,
        Long totalMinor,
        String currency,
        SplitMethod splitMethod,
        LocalDate expenseDate,
        String category,
        String note,
        String receiptRef,
        SplitExpenseStatus status,
        UUID replacesExpenseId,
        Long version,
        List<SplitShareDto> shares,
        Instant createdAt,
        Instant updatedAt
) {
}
