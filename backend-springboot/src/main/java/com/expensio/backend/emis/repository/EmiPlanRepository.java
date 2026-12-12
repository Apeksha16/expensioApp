package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiPlan;
import com.expensio.backend.emis.domain.EmiPlanStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmiPlanRepository extends JpaRepository<EmiPlan, UUID> {

    List<EmiPlan> findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(UUID userId);

    List<EmiPlan> findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(UUID userId, EmiPlanStatus status);

    Optional<EmiPlan> findByIdAndUserIdAndDeletedAtIsNull(UUID id, UUID userId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT e FROM EmiPlan e WHERE e.id = :id AND e.userId = :userId AND e.deletedAt IS NULL")
    Optional<EmiPlan> findByIdAndUserIdForUpdate(@Param("id") UUID id, @Param("userId") UUID userId);
}
