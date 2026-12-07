package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.repository.BudgetRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.LocalDate;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@Component
public class BudgetAlertScheduler {

    private static final Logger log = LoggerFactory.getLogger(BudgetAlertScheduler.class);

    private final BudgetRepository budgetRepository;
    private final BudgetAlertService budgetAlertService;
    private final Clock clock;

    public BudgetAlertScheduler(BudgetRepository budgetRepository, BudgetAlertService budgetAlertService, Clock clock) {
        this.budgetRepository = budgetRepository;
        this.budgetAlertService = budgetAlertService;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Two instances can run this together. Each threshold insert is one statement with
     * ON CONFLICT DO NOTHING, and a notification is written only for a row this call inserted.
     * The baseline claim is the same single-row insert, so only one instance seeds.
     */
    @Scheduled(cron = "${app.budgets.alert-cron:0 20 * * * *}", zone = "Asia/Kolkata")
    public void evaluateOpenMonth() {
        LocalDate today = BudgetPace.today(clock);
        List<Budget> budgets = budgetRepository.findByYearAndMonth(today.getYear(), today.getMonthValue());
        Set<UUID> users = new LinkedHashSet<>();
        for (Budget budget : budgets) {
            if (budget.getUserId() != null) {
                users.add(budget.getUserId());
            }
        }
        for (UUID userId : users) {
            try {
                budgetAlertService.evaluateUserMonth(userId, today.getYear(), today.getMonthValue());
            } catch (RuntimeException ex) {
                log.error("Budget alert check failed for user {}: {}", userId, ex.getMessage(), ex);
            }
        }
    }
}
