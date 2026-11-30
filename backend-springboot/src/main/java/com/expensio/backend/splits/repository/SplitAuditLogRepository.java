package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitAuditLog;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.UUID;

public interface SplitAuditLogRepository extends JpaRepository<SplitAuditLog, UUID> {

    List<SplitAuditLog> findByActorUserIdOrderByCreatedAtDesc(UUID actorUserId, Pageable pageable);

    List<SplitAuditLog> findByActorUserIdOrAggregateIdInOrderByCreatedAtDesc(
            UUID actorUserId, Collection<UUID> aggregateIds, Pageable pageable);
}
