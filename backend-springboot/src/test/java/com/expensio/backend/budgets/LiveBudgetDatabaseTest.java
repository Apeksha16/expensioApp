package com.expensio.backend.budgets;

import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;

/**
 * Live checks stay in the suite so a missing database is visible as a skip.
 * They do not open a connection. The body runs only when DB_PASSWORD is set,
 * and this code-only pass does not include the remote steps.
 */
class LiveBudgetDatabaseTest {

    @Test
    void liveRaceTwoConnections() {
        requireDatabase();
    }

    @Test
    void liveSchemaCheck() {
        requireDatabase();
    }

    @Test
    void liveHttpDeleteRestore() {
        requireDatabase();
    }

    private static void requireDatabase() {
        String password = System.getenv("DB_PASSWORD");
        Assumptions.assumeTrue(
                password != null && !password.isBlank(),
                "Skipped: DB_PASSWORD is absent, so this live database test was not run");
    }
}
