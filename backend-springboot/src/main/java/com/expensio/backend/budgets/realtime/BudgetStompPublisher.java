package com.expensio.backend.budgets.realtime;

import org.springframework.messaging.simp.SimpMessagingTemplate;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.UUID;

@Component
public class BudgetStompPublisher implements BudgetMonthSignal {

    public static final String BUDGETS_QUEUE = "/queue/budgets";

    private final SimpMessagingTemplate messagingTemplate;

    public BudgetStompPublisher(SimpMessagingTemplate messagingTemplate) {
        this.messagingTemplate = messagingTemplate;
    }

    @Override
    public void monthChanged(UUID userId, int month, int year) {
        if (userId == null || messagingTemplate == null) {
            return;
        }
        messagingTemplate.convertAndSendToUser(
                userId.toString(),
                BUDGETS_QUEUE,
                new BudgetRealtimeEvent(UUID.randomUUID(), "BUDGET_MONTH_CHANGED", month, year, Instant.now())
        );
    }
}
