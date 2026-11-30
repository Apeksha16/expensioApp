package com.expensio.backend.expenses.policy;

import java.util.UUID;

/**
 * Module boundary for checking whether an expense has settled split shares
 * recorded by the Splits module before permitting edits or deletion.
 */
public interface ExpenseSettlementPolicy {

    boolean hasSettledShares(UUID expenseId);
}
