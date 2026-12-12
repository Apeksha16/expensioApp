package com.expensio.backend.emis.repository;

import com.expensio.backend.emis.domain.EmiIdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;
import java.util.UUID;

public interface EmiIdempotencyKeyRepository extends JpaRepository<EmiIdempotencyKey, UUID> {

    Optional<EmiIdempotencyKey> findByUserIdAndOperationAndIdempotencyKey(
            UUID userId, String operation, String idempotencyKey);
}
