package com.expensio.backend.budgets.policy;

import com.expensio.backend.budgets.domain.BudgetSource;

import java.util.Map;
import java.util.UUID;

/**
 * Internal module boundary implemented by the Expenses module to provide
 * authoritative monthly spending per budget and unallocated ("Others") spending.
 */
public interface BudgetExpenseProvider {

    Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month);

    long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source);

    default boolean assignParticipantShareToBudget(UUID userId, UUID expenseId, UUID budgetId) {
        return false;
    }
}
