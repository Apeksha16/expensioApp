package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.SplitMethod;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record UpdateSplitExpenseRequest(
        UUID payerParticipantId,

        @NotBlank(message = "title is required")
        @Size(max = 120)
        String title,

        @NotNull(message = "totalMinor is required")
        @Positive(message = "totalMinor must be greater than 0")
        Long totalMinor,

        @NotNull(message = "splitMethod is required")
        SplitMethod splitMethod,

        @NotNull(message = "expenseDate is required")
        LocalDate expenseDate,

        @Size(max = 64)
        String category,

        @Size(max = 500)
        String note,

        @Size(max = 255)
        String receiptRef,

        @NotEmpty(message = "shares are required")
        @Valid
        List<SplitShareInput> shares,

        Long version
) {
}
