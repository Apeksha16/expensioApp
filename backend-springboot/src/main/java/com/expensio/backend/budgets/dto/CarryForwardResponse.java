package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.CarryForwardStatus;

import java.util.List;
import java.util.UUID;

public record CarryForwardResponse(
        int sourceMonth,
        int sourceYear,
        int targetMonth,
        int targetYear,
        int createdCount,
        int skippedDuplicateCount,
        int skippedInsufficientFundsCount,
        List<CarryForwardItemResult> results
) {
    public record CarryForwardItemResult(
            UUID originalBudgetId,
            UUID generatedBudgetId,
            String categoryId,
            CarryForwardStatus status,
            String reason
    ) {
    }
}
