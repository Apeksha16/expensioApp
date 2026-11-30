package com.expensio.backend.expenses.dto;

import com.expensio.backend.expenses.domain.PaymentMode;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import jakarta.validation.constraints.Size;

import java.time.LocalDate;

public record UpdateExpenseRequest(
        @NotBlank(message = "name is required")
        @Size(max = 120, message = "name must not exceed 120 characters")
        String name,

        @NotNull(message = "amountMinor is required")
        @Positive(message = "amountMinor must be greater than 0")
        Long amountMinor,

        @NotNull(message = "paymentMode is required")
        PaymentMode paymentMode,

        @Size(max = 64, message = "categoryId must not exceed 64 characters")
        String categoryId,

        @NotNull(message = "expenseDate is required")
        LocalDate expenseDate,

        @Valid
        ExpenseSplitRequest split,

        Long version
) {
}
