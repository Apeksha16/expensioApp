package com.expensio.backend.budgets.policy;

import com.expensio.backend.budgets.domain.BudgetSource;

import java.util.Map;
import java.util.UUID;

/**
 * Default zero-spending stub used until the Expenses module is wired in.
 */
public class DefaultBudgetExpenseProvider implements BudgetExpenseProvider {

    @Override
    public Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month) {
        return Map.of();
    }

    @Override
    public long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source) {
        return 0L;
    }
}
