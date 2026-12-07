package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.BudgetAlertState;

import java.util.List;

public interface BudgetAlertStateRepositoryCustom {

    /**
     * Inserts every missing threshold in one statement. Rows that lose the unique-key race are omitted.
     */
    List<BudgetAlertState> insertAllIfAbsent(List<BudgetAlertState> rows);
}
