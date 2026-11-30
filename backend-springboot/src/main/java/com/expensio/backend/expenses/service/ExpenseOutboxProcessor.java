package com.expensio.backend.expenses.service;

import com.expensio.backend.expenses.domain.ExpenseOutboxEvent;
import com.expensio.backend.expenses.repository.ExpenseOutboxEventRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class ExpenseOutboxProcessor {

    private static final Logger log = LoggerFactory.getLogger(ExpenseOutboxProcessor.class);
    private static final int MAX_RETRIES = 5;

    private final ExpenseOutboxEventRepository outboxEventRepository;

    public ExpenseOutboxProcessor(ExpenseOutboxEventRepository outboxEventRepository) {
        this.outboxEventRepository = outboxEventRepository;
    }

    @Scheduled(fixedDelayString = "${app.expenses.outbox-poll-ms:30000}")
    @Transactional
    public void processPendingEvents() {
        Instant now = Instant.now();
        List<ExpenseOutboxEvent> pending = outboxEventRepository
                .findByStatusAndNextAttemptAtLessThanEqualOrderByCreatedAtAsc("PENDING", now, PageRequest.of(0, 50));
        for (ExpenseOutboxEvent event : pending) {
            try {
                log.debug("Dispatching expense outbox event {} type={}", event.getId(), event.getEventType());
                event.setStatus("PROCESSED");
                outboxEventRepository.save(event);
            } catch (Exception ex) {
                int retries = event.getRetryCount() + 1;
                event.setRetryCount(retries);
                if (retries >= MAX_RETRIES) {
                    event.setStatus("FAILED");
                } else {
                    event.setNextAttemptAt(now.plus((long) Math.pow(2, retries), ChronoUnit.MINUTES));
                }
                outboxEventRepository.save(event);
            }
        }
    }
}
