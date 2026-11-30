package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitGroup;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface SplitGroupRepository extends JpaRepository<SplitGroup, UUID> {

    @Query("""
            SELECT DISTINCT g FROM SplitGroup g
            JOIN SplitGroupMember m ON m.groupId = g.id
            WHERE m.participantId = :participantId
              AND m.leftAt IS NULL
              AND g.archivedAt IS NULL
            ORDER BY g.createdAt DESC
            """)
    List<SplitGroup> findActiveByParticipantId(@Param("participantId") UUID participantId);
}
