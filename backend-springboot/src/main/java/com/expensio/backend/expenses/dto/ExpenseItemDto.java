package com.expensio.backend.expenses.dto;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.expenses.domain.PaymentMode;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

public record ExpenseItemDto(
        UUID id,
        String name,
        Long amountMinor,
        Long userShareMinor,
        String currency,
        PaymentMode paymentMode,
        BudgetSource derivedSource,
        String categoryId,
        String categoryName,
        String iconId,
        LocalDate expenseDate,
        boolean isSplit,
        UUID creatorUserId,
        String creatorName,
        boolean canEdit,
        boolean canDelete,
        Long version,
        Instant createdAt,
        Instant updatedAt,
        List<ExpenseParticipantDto> participants
) {
}
