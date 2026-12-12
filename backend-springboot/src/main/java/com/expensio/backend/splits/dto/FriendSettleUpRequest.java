package com.expensio.backend.splits.dto;

import com.expensio.backend.splits.domain.SplitPaymentMethod;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;
import java.util.UUID;

public record FriendSettleUpRequest(
        @NotNull(message = "amountMinor is required")
        @Positive(message = "amountMinor must be greater than 0")
        Long amountMinor,

        @NotNull(message = "method is required")
        SplitPaymentMethod method,

        @Size(max = 300)
        String note,

        LocalDate paymentDate,

        UUID groupId
) {
}
