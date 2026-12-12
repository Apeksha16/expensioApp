package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiAuditLog;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.UUID;

public interface EmiAuditLogRepository extends JpaRepository<EmiAuditLog, UUID> {
}
