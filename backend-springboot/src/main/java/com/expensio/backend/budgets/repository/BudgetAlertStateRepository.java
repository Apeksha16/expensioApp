package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.BudgetAlertState;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BudgetAlertStateRepository extends JpaRepository<BudgetAlertState, UUID>, BudgetAlertStateRepositoryCustom {

    Optional<BudgetAlertState> findByBudgetIdAndPeriodStartAndThreshold(UUID budgetId, LocalDate periodStart, int threshold);

    List<BudgetAlertState> findByBudgetIdInAndPeriodStart(Collection<UUID> budgetIds, LocalDate periodStart);

    @Modifying
    @Query("DELETE FROM BudgetAlertState s WHERE s.id IN :ids")
    int deleteByIdIn(@Param("ids") Collection<UUID> ids);

    /**
     * Returns 1 when this threshold is recorded for the first time, 0 when the unique key already exists.
     * ON CONFLICT does not abort the surrounding expense transaction.
     */
    @Modifying
    @Query(value = """
            INSERT INTO budget_alert_state (id, budget_id, period_start, threshold, fired_at)
            VALUES (:id, :budgetId, :periodStart, :threshold, :firedAt)
            ON CONFLICT (budget_id, period_start, threshold) DO NOTHING
            """, nativeQuery = true)
    int insertIfAbsent(
            @Param("id") UUID id,
            @Param("budgetId") UUID budgetId,
            @Param("periodStart") LocalDate periodStart,
            @Param("threshold") int threshold,
            @Param("firedAt") Instant firedAt
    );

    @Query(value = "SELECT COUNT(*) FROM budget_alert_baseline WHERE id = 1", nativeQuery = true)
    long baselineClaimCount();

    @Modifying
    @Query(value = """
            INSERT INTO budget_alert_baseline (id, seeded_at)
            VALUES (1, :seededAt)
            ON CONFLICT (id) DO NOTHING
            """, nativeQuery = true)
    int claimBaseline(@Param("seededAt") Instant seededAt);
}
