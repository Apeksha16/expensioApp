package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitExpense;
import com.expensio.backend.splits.domain.SplitExpenseStatus;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.UUID;

public interface SplitExpenseRepository extends JpaRepository<SplitExpense, UUID> {

    @Query("""
            SELECT DISTINCT e FROM SplitExpense e
            LEFT JOIN SplitShare s ON s.splitExpenseId = e.id
            WHERE e.status = :status
              AND (e.payerParticipantId = :participantId OR s.participantId = :participantId OR e.creatorUserId = :participantId)
            ORDER BY e.expenseDate DESC, e.createdAt DESC
            """)
    List<SplitExpense> findInvolvingParticipant(
            @Param("participantId") UUID participantId,
            @Param("status") SplitExpenseStatus status);

    List<SplitExpense> findByGroupIdAndStatusOrderByExpenseDateDescCreatedAtDesc(UUID groupId, SplitExpenseStatus status);

    List<SplitExpense> findByLinkedExpenseIdAndStatus(UUID linkedExpenseId, SplitExpenseStatus status);

    @Query("""
            SELECT DISTINCT e FROM SplitExpense e
            LEFT JOIN SplitShare s ON s.splitExpenseId = e.id
            WHERE e.status = com.expensio.backend.splits.domain.SplitExpenseStatus.ACTIVE
              AND (
                (e.payerParticipantId = :a AND s.participantId = :b)
                OR (e.payerParticipantId = :b AND s.participantId = :a)
              )
            """)
    List<SplitExpense> findActiveBetween(@Param("a") UUID a, @Param("b") UUID b);
}
