package com.expensio.backend.subscriptions.repository;

import com.expensio.backend.subscriptions.domain.SubscriptionIdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface SubscriptionIdempotencyKeyRepository extends JpaRepository<SubscriptionIdempotencyKey, UUID> {

    Optional<SubscriptionIdempotencyKey> findByUserIdAndOperationAndIdempotencyKey(
            UUID userId, String operation, String idempotencyKey);
}
