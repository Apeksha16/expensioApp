package com.expensio.backend.expenses.repository;

import com.expensio.backend.expenses.domain.ExpenseAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface ExpenseAuditLogRepository extends JpaRepository<ExpenseAuditLog, UUID> {
}
