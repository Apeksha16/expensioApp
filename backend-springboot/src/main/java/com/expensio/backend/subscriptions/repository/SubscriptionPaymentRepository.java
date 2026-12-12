package com.expensio.backend.subscriptions.repository;

import com.expensio.backend.subscriptions.domain.SubscriptionPayment;
import com.expensio.backend.subscriptions.domain.SubscriptionPaymentStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface SubscriptionPaymentRepository extends JpaRepository<SubscriptionPayment, UUID> {

    Optional<SubscriptionPayment> findBySubscriptionIdAndBillingMonthAndStatus(
            UUID subscriptionId, String billingMonth, SubscriptionPaymentStatus status);

    List<SubscriptionPayment> findBySubscriptionIdInAndBillingMonthAndStatus(
            Collection<UUID> subscriptionIds, String billingMonth, SubscriptionPaymentStatus status);

    List<SubscriptionPayment> findBySubscriptionIdOrderByCreatedAtDesc(UUID subscriptionId, Pageable pageable);

    Optional<SubscriptionPayment> findByIdAndSubscriptionIdAndUserId(UUID id, UUID subscriptionId, UUID userId);

    List<SubscriptionPayment> findBySubscriptionIdAndStatusOrderByBillingMonthDesc(
            UUID subscriptionId, SubscriptionPaymentStatus status);
}
