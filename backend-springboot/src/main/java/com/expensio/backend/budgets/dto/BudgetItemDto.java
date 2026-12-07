package com.expensio.backend.budgets.dto;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.domain.PaceStatus;

import java.time.Instant;
import java.util.UUID;

public record BudgetItemDto(
        UUID id,
        String name,
        String categoryId,
        String iconId,
        long allocatedMinor,
        long spentMinor,
        long remainingMinor,
        long overspentMinor,
        double progressPercent,
        double visualFillPercent,
        BudgetStatus status,
        String currency,
        BudgetSource source,
        int month,
        int year,
        boolean carryForward,
        UUID originalBudgetId,
        Instant createdAt,
        Instant updatedAt,
        double percentUsed,
        int daysLeft,
        long safeToSpendMinorPerDay,
        long projectedSpendMinor,
        PaceStatus paceStatus
) {
}
