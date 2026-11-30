package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.BudgetAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.UUID;

public interface BudgetAuditLogRepository extends JpaRepository<BudgetAuditLog, UUID> {

    List<BudgetAuditLog> findByUserIdOrderByCreatedAtDesc(UUID userId);
}
