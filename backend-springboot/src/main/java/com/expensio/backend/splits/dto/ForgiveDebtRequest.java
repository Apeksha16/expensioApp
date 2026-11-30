package com.expensio.backend.splits.dto;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.util.UUID;

public record ForgiveDebtRequest(
        UUID groupId,

        @NotNull(message = "debtorParticipantId is required")
        UUID debtorParticipantId,

        @NotNull(message = "amountMinor is required")
        @Positive(message = "amountMinor must be greater than 0")
        Long amountMinor,

        @Size(max = 300)
        String note
) {
}
