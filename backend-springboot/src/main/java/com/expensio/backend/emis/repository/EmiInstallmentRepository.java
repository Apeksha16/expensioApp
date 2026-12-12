package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiInstallment;
import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmiInstallmentRepository extends JpaRepository<EmiInstallment, UUID> {

    List<EmiInstallment> findByEmiIdOrderBySequenceNumberAsc(UUID emiId);

    List<EmiInstallment> findByEmiIdInOrderBySequenceNumberAsc(Collection<UUID> emiIds);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT i FROM EmiInstallment i WHERE i.id = :id AND i.emiId = :emiId")
    Optional<EmiInstallment> findByIdAndEmiIdForUpdate(@Param("id") UUID id, @Param("emiId") UUID emiId);

    List<EmiInstallment> findByEmiIdInAndDueDateBetweenOrderByDueDateAsc(
            Collection<UUID> emiIds, LocalDate from, LocalDate to);
}
