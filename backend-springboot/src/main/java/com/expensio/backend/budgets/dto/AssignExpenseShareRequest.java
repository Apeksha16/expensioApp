package com.expensio.backend.budgets.dto;

import jakarta.validation.constraints.NotNull;

import java.util.UUID;

public record AssignExpenseShareRequest(
        @NotNull(message = "expenseId is required")
        UUID expenseId,

        UUID budgetId
) {
}
