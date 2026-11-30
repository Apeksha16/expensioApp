package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitPayment;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface SplitPaymentRepository extends JpaRepository<SplitPayment, UUID> {

    @Query("""
            SELECT p FROM SplitPayment p
            WHERE p.payerParticipantId = :participantId OR p.payeeParticipantId = :participantId
            ORDER BY p.createdAt DESC
            """)
    List<SplitPayment> findInvolvingParticipant(@Param("participantId") UUID participantId);

    @Query("""
            SELECT p FROM SplitPayment p
            WHERE (p.payerParticipantId = :a AND p.payeeParticipantId = :b)
               OR (p.payerParticipantId = :b AND p.payeeParticipantId = :a)
            ORDER BY p.createdAt DESC
            """)
    List<SplitPayment> findBetween(@Param("a") UUID a, @Param("b") UUID b);

    List<SplitPayment> findByGroupIdOrderByCreatedAtDesc(UUID groupId);
}
