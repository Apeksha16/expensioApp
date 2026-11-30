package com.expensio.backend.expenses.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record SplitParticipantRequest(
        @NotNull(message = "participant userId is required")
        UUID userId,

        @Min(value = 0, message = "shareMinor must be zero or positive")
        Long shareMinor
) {
}
