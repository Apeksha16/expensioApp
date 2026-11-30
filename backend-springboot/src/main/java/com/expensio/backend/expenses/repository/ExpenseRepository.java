package com.expensio.backend.expenses.repository;

import com.expensio.backend.expenses.domain.Expense;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ExpenseRepository extends JpaRepository<Expense, UUID> {

    Optional<Expense> findByIdAndDeletedAtIsNull(UUID id);

    @Query("""
            SELECT DISTINCT e FROM Expense e
            LEFT JOIN ExpenseParticipant p ON p.expenseId = e.id AND p.userId = :userId
            WHERE e.deletedAt IS NULL
              AND (e.creatorUserId = :userId OR p.userId = :userId)
              AND e.expenseDate >= :startDate
              AND e.expenseDate <= :endDate
            ORDER BY e.expenseDate DESC, e.createdAt DESC, e.id DESC
            """)
    List<Expense> findVisibleForMonthFirstPage(
            @Param("userId") UUID userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            Pageable pageable);

    @Query("""
            SELECT DISTINCT e FROM Expense e
            LEFT JOIN ExpenseParticipant p ON p.expenseId = e.id AND p.userId = :userId
            WHERE e.deletedAt IS NULL
              AND (e.creatorUserId = :userId OR p.userId = :userId)
              AND e.expenseDate >= :startDate
              AND e.expenseDate <= :endDate
              AND (
                    e.expenseDate < :cursorDate
                    OR (e.expenseDate = :cursorDate AND e.createdAt < :cursorCreatedAt)
                    OR (e.expenseDate = :cursorDate AND e.createdAt = :cursorCreatedAt AND e.id < :cursorId)
              )
            ORDER BY e.expenseDate DESC, e.createdAt DESC, e.id DESC
            """)
    List<Expense> findVisibleForMonthAfterCursor(
            @Param("userId") UUID userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate,
            @Param("cursorDate") LocalDate cursorDate,
            @Param("cursorCreatedAt") Instant cursorCreatedAt,
            @Param("cursorId") UUID cursorId,
            Pageable pageable);

    @Query("""
            SELECT DISTINCT e FROM Expense e
            LEFT JOIN ExpenseParticipant p ON p.expenseId = e.id AND p.userId = :userId
            WHERE e.deletedAt IS NULL
              AND (e.creatorUserId = :userId OR p.userId = :userId)
              AND e.expenseDate >= :startDate
              AND e.expenseDate <= :endDate
            """)
    List<Expense> findAllVisibleForMonth(
            @Param("userId") UUID userId,
            @Param("startDate") LocalDate startDate,
            @Param("endDate") LocalDate endDate);
}
