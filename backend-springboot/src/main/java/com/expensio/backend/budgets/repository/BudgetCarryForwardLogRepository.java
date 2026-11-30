package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.BudgetCarryForwardLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface BudgetCarryForwardLogRepository extends JpaRepository<BudgetCarryForwardLog, UUID> {

    boolean existsByOriginalBudgetIdAndTargetYearAndTargetMonth(UUID originalBudgetId, int targetYear, int targetMonth);
}
