package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.repository.BudgetRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

import java.time.Clock;
import java.time.YearMonth;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

@Component
public class BudgetCarryForwardScheduler {

    private static final Logger log = LoggerFactory.getLogger(BudgetCarryForwardScheduler.class);

    private final BudgetRepository budgetRepository;
    private final BudgetCarryForwardService carryForwardService;
    private final Clock clock;

    public BudgetCarryForwardScheduler(
            BudgetRepository budgetRepository,
            BudgetCarryForwardService carryForwardService,
            Clock clock) {
        this.budgetRepository = budgetRepository;
        this.carryForwardService = carryForwardService;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Scheduled(cron = "${app.budgets.carry-forward-cron:0 5 0 1 * *}", zone = "UTC")
    public void runMonthlyCarryForward() {
        YearMonth previous = YearMonth.now(clock).minusMonths(1);
        List<Budget> candidates = budgetRepository.findByYearAndMonthAndCarryForwardTrue(
                previous.getYear(), previous.getMonthValue());

        Set<UUID> userIds = candidates.stream()
                .map(Budget::getUserId)
                .collect(Collectors.toSet());

        for (UUID userId : userIds) {
            try {
                carryForwardService.executeCarryForwardForUser(userId, previous.getMonthValue(), previous.getYear());
            } catch (Exception ex) {
                log.error("Failed scheduled budget carry-forward for user {}: {}", userId, ex.getMessage(), ex);
            }
        }
    }
}
