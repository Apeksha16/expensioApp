package com.expensio.backend.budgets.repository;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface BudgetRepository extends JpaRepository<Budget, UUID> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM Budget b WHERE b.id = :id")
    Optional<Budget> findByIdForUpdate(@Param("id") UUID id);

    List<Budget> findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(UUID userId, int year, int month);

    List<Budget> findByUserIdAndCarryForwardTrueOrderByYearDescMonthDescCreatedAtAscIdAsc(UUID userId);

    @Query("""
            SELECT COALESCE(SUM(b.amountMinor), 0)
            FROM Budget b
            WHERE b.userId = :userId
              AND b.source = :source
              AND b.year = :year
              AND b.month = :month
              AND (:excludeId IS NULL OR b.id <> :excludeId)
            """)
    long sumAllocatedMinorBySourceAndPeriod(
            @Param("userId") UUID userId,
            @Param("source") BudgetSource source,
            @Param("year") int year,
            @Param("month") int month,
            @Param("excludeId") UUID excludeId
    );

    @Query("""
            SELECT COUNT(b) > 0
            FROM Budget b
            WHERE b.userId = :userId
              AND LOWER(b.categoryId) = LOWER(:categoryId)
              AND b.source = :source
              AND b.year = :year
              AND b.month = :month
              AND (:excludeId IS NULL OR b.id <> :excludeId)
            """)
    boolean existsDuplicateInPeriod(
            @Param("userId") UUID userId,
            @Param("categoryId") String categoryId,
            @Param("source") BudgetSource source,
            @Param("year") int year,
            @Param("month") int month,
            @Param("excludeId") UUID excludeId
    );

    List<Budget> findByYearAndMonth(int year, int month);

    List<Budget> findByYearAndMonthAndCarryForwardTrue(int year, int month);

    List<Budget> findByUserIdAndYearAndMonthAndCarryForwardTrue(UUID userId, int year, int month);
}
