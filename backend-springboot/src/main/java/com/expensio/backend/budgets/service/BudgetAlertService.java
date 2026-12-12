package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAlertState;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.repository.BudgetAlertStateRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.notifications.service.NotificationService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

@Service
public class BudgetAlertService {

    private static final Logger log = LoggerFactory.getLogger(BudgetAlertService.class);
    static final String TYPE = "BUDGET_THRESHOLD";

    private final BudgetRepository budgetRepository;
    private final BudgetAlertStateRepository alertStateRepository;
    private final BudgetExpenseProvider expenseProvider;
    private final NotificationService notificationService;
    private final Clock clock;

    @Value("${app.budgets.seed-alerts-on-startup:true}")
    private boolean seedOnStartup = true;

    public BudgetAlertService(
            BudgetRepository budgetRepository,
            BudgetAlertStateRepository alertStateRepository,
            BudgetExpenseProvider expenseProvider,
            NotificationService notificationService,
            Clock clock) {
        this.budgetRepository = budgetRepository;
        this.alertStateRepository = alertStateRepository;
        this.expenseProvider = expenseProvider;
        this.notificationService = notificationService;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    /**
     * Single entry point. Every caller passes the users whose spend changed and every month involved.
     * A date move passes both months. A shared expense passes every participant, not only the actor.
     */
    @Transactional
    public void onSpendChanged(Collection<UUID> userIds, LocalDate... dates) {
        Set<YearMonth> months = new LinkedHashSet<>();
        if (dates != null) {
            for (LocalDate date : dates) {
                if (date != null) {
                    months.add(YearMonth.from(date));
                }
            }
        }
        if (userIds == null || months.isEmpty()) {
            return;
        }
        for (UUID userId : new LinkedHashSet<>(userIds)) {
            if (userId == null) {
                continue;
            }
            for (YearMonth month : months) {
                evaluateUserMonth(userId, month.getYear(), month.getMonthValue());
            }
        }
    }

    @Transactional
    public void onExpenseTouched(UUID userId, LocalDate... dates) {
        onSpendChanged(userId == null ? List.of() : List.of(userId), dates);
    }

    @Transactional
    public void evaluateUserMonth(UUID userId, int year, int month) {
        evaluateUserMonth(userId, year, month, true);
    }

    /**
     * @param notify false records thresholds that are already crossed and does not write a notification.
     *               Used once at startup so a deploy does not alert on history.
     */
    @Transactional
    public void evaluateUserMonth(UUID userId, int year, int month, boolean notify) {
        List<Budget> budgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(userId, year, month);
        if (budgets.isEmpty()) {
            return;
        }
        YearMonth period = YearMonth.of(year, month);
        if (period.isAfter(YearMonth.from(BudgetPace.today(clock)))) {
            return;
        }
        Map<UUID, Long> spentByBudget = expenseProvider.getSpentMinorByBudget(userId, year, month);
        LocalDate periodStart = period.atDay(1);
        syncThresholds(budgets.stream().filter(budget -> userId.equals(budget.getUserId())).toList(),
                periodStart, spentByBudget, Instant.now(clock), notify);
    }

    /**
     * Every newly crossed threshold is stored. One expense that jumps several thresholds sends one
     * notification, for the highest threshold that was stored in this call. A drop below a threshold
     * deletes that row so a later crossing can fire again.
     */
    private void syncThresholds(List<Budget> budgets, LocalDate periodStart, Map<UUID, Long> spentByBudget, Instant now, boolean notify) {
        if (budgets.isEmpty()) {
            return;
        }
        List<UUID> budgetIds = budgets.stream().map(Budget::getId).toList();
        Map<String, BudgetAlertState> existing = new HashMap<>();
        for (BudgetAlertState state : alertStateRepository.findByBudgetIdInAndPeriodStart(budgetIds, periodStart)) {
            existing.put(state.getBudgetId() + ":" + state.getThreshold(), state);
        }
        List<BudgetAlertState> toInsert = new ArrayList<>();
        List<UUID> toDelete = new ArrayList<>();
        for (Budget budget : budgets) {
            long spent = spentByBudget.getOrDefault(budget.getId(), 0L);
            long allocated = budget.getAmountMinor() == null ? 0L : budget.getAmountMinor();
            for (int threshold : BudgetPace.THRESHOLDS) {
                String key = budget.getId() + ":" + threshold;
                boolean crossed = BudgetPace.thresholdCrossed(allocated, spent, threshold);
                BudgetAlertState row = existing.get(key);
                if (crossed && row == null) {
                    toInsert.add(new BudgetAlertState(budget.getId(), periodStart, threshold, now));
                } else if (!crossed && row != null && row.getId() != null) {
                    toDelete.add(row.getId());
                }
            }
        }
        List<BudgetAlertState> inserted = toInsert.isEmpty() ? List.of() : alertStateRepository.insertAllIfAbsent(toInsert);
        if (!toDelete.isEmpty()) {
            alertStateRepository.deleteByIdIn(toDelete);
        }
        if (!notify || inserted.isEmpty()) {
            return;
        }
        Map<UUID, Budget> byId = new HashMap<>();
        for (Budget budget : budgets) {
            byId.put(budget.getId(), budget);
        }
        Map<UUID, BudgetAlertState> highest = new HashMap<>();
        for (BudgetAlertState row : inserted) {
            highest.merge(row.getBudgetId(), row, (left, right) -> left.getThreshold() >= right.getThreshold() ? left : right);
        }
        for (BudgetAlertState row : highest.values()) {
            Budget budget = byId.get(row.getBudgetId());
            if (budget == null) {
                continue;
            }
            notificationService.create(
                    budget.getUserId(),
                    TYPE,
                    budget.getName() + " reached " + row.getThreshold() + "%",
                    budget.getName() + " has used " + row.getThreshold() + "% of this month's budget.",
                    "{\"budgetId\":\"" + budget.getId() + "\",\"threshold\":" + row.getThreshold()
                            + ",\"month\":" + periodStart.getMonthValue()
                            + ",\"year\":" + periodStart.getYear() + "}"
            );
        }
    }

    @EventListener(ApplicationReadyEvent.class)
    @Transactional
    public void seedOpenMonthWithoutNotifying() {
        if (!seedOnStartup) {
            return;
        }
        if (alertStateRepository.baselineClaimCount() > 0) {
            return;
        }
        try {
            LocalDate today = BudgetPace.today(clock);
            Set<UUID> users = new LinkedHashSet<>();
            for (Budget budget : budgetRepository.findByYearAndMonth(today.getYear(), today.getMonthValue())) {
                if (budget.getUserId() != null) {
                    users.add(budget.getUserId());
                }
            }
            for (UUID userId : users) {
                evaluateUserMonth(userId, today.getYear(), today.getMonthValue(), false);
            }
            alertStateRepository.claimBaseline(Instant.now(clock));
        } catch (RuntimeException ex) {
            log.warn("Budget alert baseline was not recorded: {}", ex.getMessage());
        }
    }
}
