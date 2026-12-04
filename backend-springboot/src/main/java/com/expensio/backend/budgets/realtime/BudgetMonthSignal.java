package com.expensio.backend.budgets.realtime;

import java.util.UUID;

/** Thin invalidation so clients refetch GET /budgets for the affected month. */
public interface BudgetMonthSignal {

    void monthChanged(UUID userId, int month, int year);
}
