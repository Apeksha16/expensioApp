package com.expensio.backend.splits.repository;

import com.expensio.backend.splits.domain.SplitOutboxEvent;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public interface SplitOutboxEventRepository extends JpaRepository<SplitOutboxEvent, UUID> {

    List<SplitOutboxEvent> findByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc(
            String status, Instant now, Pageable pageable);
}
