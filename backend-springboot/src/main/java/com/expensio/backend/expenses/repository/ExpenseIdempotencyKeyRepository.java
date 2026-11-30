package com.expensio.backend.expenses.repository;

import com.expensio.backend.expenses.domain.ExpenseIdempotencyKey;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

public interface ExpenseIdempotencyKeyRepository extends JpaRepository<ExpenseIdempotencyKey, UUID> {

    Optional<ExpenseIdempotencyKey> findByUserIdAndIdempotencyKey(UUID userId, String idempotencyKey);

    void deleteByExpiresAtBefore(Instant cutoff);
}
