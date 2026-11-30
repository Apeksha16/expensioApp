package com.expensio.backend.expenses.dto;

import com.expensio.backend.expenses.domain.SplitType;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;

import java.util.List;

public record ExpenseSplitRequest(
        @NotNull(message = "splitType is required")
        SplitType splitType,

        @NotEmpty(message = "participants are required when split is enabled")
        @Valid
        List<SplitParticipantRequest> participants
) {
}
