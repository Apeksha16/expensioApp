package com.expensio.backend.budgets.policy;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.dto.AllocatedExpenseDto;
import com.expensio.backend.budgets.dto.UnallocatedExpenseDto;

import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * Internal module boundary implemented by the Expenses module to provide
 * authoritative monthly spending per budget and unallocated ("Others") spending.
 */
public interface BudgetExpenseProvider {

    Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month);

    long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source);

    default List<UnallocatedExpenseDto> listUnallocatedExpenses(UUID userId, int year, int month, BudgetSource source) {
        return List.of();
    }

    default List<AllocatedExpenseDto> listAllocatedExpenses(UUID userId, UUID budgetId) {
        return List.of();
    }

    default boolean assignParticipantShareToBudget(UUID userId, UUID expenseId, UUID budgetId) {
        return false;
    }
}
