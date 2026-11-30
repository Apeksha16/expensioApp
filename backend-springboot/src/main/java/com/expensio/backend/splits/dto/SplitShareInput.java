package com.expensio.backend.splits.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record SplitShareInput(
        @NotNull(message = "participantId is required")
        UUID participantId,

        @Min(value = 0, message = "shareMinor must be zero or positive")
        Long shareMinor,

        @Min(value = 0, message = "percentageBps must be zero or positive")
        Integer percentageBps,

        @Min(value = 0, message = "weight must be zero or positive")
        Integer weight
) {
}
