package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiPayment;
import com.expensio.backend.emis.domain.EmiPaymentStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface EmiPaymentRepository extends JpaRepository<EmiPayment, UUID> {

    Optional<EmiPayment> findByInstallmentIdAndStatus(UUID installmentId, EmiPaymentStatus status);

    List<EmiPayment> findByEmiIdAndStatus(UUID emiId, EmiPaymentStatus status);

    List<EmiPayment> findByEmiIdInAndStatus(Collection<UUID> emiIds, EmiPaymentStatus status);

    List<EmiPayment> findByEmiIdOrderByCreatedAtDesc(UUID emiId, Pageable pageable);

    Optional<EmiPayment> findByIdAndEmiIdAndUserId(UUID id, UUID emiId, UUID userId);
}
