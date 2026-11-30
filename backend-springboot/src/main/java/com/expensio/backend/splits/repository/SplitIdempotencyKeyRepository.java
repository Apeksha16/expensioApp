package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitIdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface SplitIdempotencyKeyRepository extends JpaRepository<SplitIdempotencyKey, UUID> {

    Optional<SplitIdempotencyKey> findByUserIdAndOperationAndIdempotencyKey(
            UUID userId, String operation, String idempotencyKey);
}
