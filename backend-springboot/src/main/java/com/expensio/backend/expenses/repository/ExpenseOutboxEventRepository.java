package com.expensio.backend.expenses.repository;

import com.expensio.backend.expenses.domain.ExpenseOutboxEvent;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface ExpenseOutboxEventRepository extends JpaRepository<ExpenseOutboxEvent, UUID> {

    List<ExpenseOutboxEvent> findByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
            String status, Instant now, Pageable pageable);
}
