package com.expensio.backend.subscriptions.repository;

import com.expensio.backend.subscriptions.domain.SubscriptionAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface SubscriptionAuditLogRepository extends JpaRepository<SubscriptionAuditLog, UUID> {
}
