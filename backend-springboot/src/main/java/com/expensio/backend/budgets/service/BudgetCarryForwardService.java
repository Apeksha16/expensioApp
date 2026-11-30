package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAuditLog;
import com.expensio.backend.budgets.domain.BudgetCarryForwardLog;
import com.expensio.backend.budgets.domain.CarryForwardStatus;
import com.expensio.backend.budgets.dto.CarryForwardResponse;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.repository.BudgetAuditLogRepository;
import com.expensio.backend.budgets.repository.BudgetCarryForwardLogRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.user.UserRepository;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

@Service
public class BudgetCarryForwardService {

    private final UserRepository userRepository;
    private final BudgetRepository budgetRepository;
    private final BudgetCarryForwardLogRepository carryForwardLogRepository;
    private final BudgetAuditLogRepository auditLogRepository;
    private final BudgetSourceService budgetSourceService;
    private final BudgetExpenseProvider expenseProvider;
    private final BudgetsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public BudgetCarryForwardService(
            UserRepository userRepository,
            BudgetRepository budgetRepository,
            BudgetCarryForwardLogRepository carryForwardLogRepository,
            BudgetAuditLogRepository auditLogRepository,
            BudgetSourceService budgetSourceService,
            BudgetExpenseProvider expenseProvider,
            BudgetsProperties properties,
            Clock clock) {
        this(userRepository, budgetRepository, carryForwardLogRepository, auditLogRepository,
                budgetSourceService, expenseProvider, properties, new FriendsRateLimiter(), clock);
    }

    @Autowired
    public BudgetCarryForwardService(
            UserRepository userRepository,
            BudgetRepository budgetRepository,
            BudgetCarryForwardLogRepository carryForwardLogRepository,
            BudgetAuditLogRepository auditLogRepository,
            BudgetSourceService budgetSourceService,
            BudgetExpenseProvider expenseProvider,
            BudgetsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.userRepository = userRepository;
        this.budgetRepository = budgetRepository;
        this.carryForwardLogRepository = carryForwardLogRepository;
        this.auditLogRepository = auditLogRepository;
        this.budgetSourceService = budgetSourceService;
        this.expenseProvider = expenseProvider;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public CarryForwardResponse processCarryForwardForUser(UUID userId, Integer sourceMonthParam, Integer sourceYearParam) {
        rateLimiter.checkAndConsume("budget_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        YearMonth current = YearMonth.now(clock);
        int sourceMonth = sourceMonthParam != null ? sourceMonthParam : current.getMonthValue();
        int sourceYear = sourceYearParam != null ? sourceYearParam : current.getYear();
        BudgetReadService.validatePeriod(sourceMonth, sourceYear);

        return executeCarryForwardForUser(userId, sourceMonth, sourceYear);
    }

    @Transactional
    public CarryForwardResponse executeCarryForwardForUser(UUID userId, int sourceMonth, int sourceYear) {
        YearMonth target = YearMonth.of(sourceYear, sourceMonth).plusMonths(1);
        int targetMonth = target.getMonthValue();
        int targetYear = target.getYear();

        List<Budget> candidates = budgetRepository.findByUserIdAndYearAndMonthAndCarryForwardTrue(
                userId, sourceYear, sourceMonth);

        if (candidates.isEmpty()) {
            return new CarryForwardResponse(sourceMonth, sourceYear, targetMonth, targetYear, 0, 0, 0, List.of());
        }

        userRepository.findByIdForUpdate(userId);

        int createdCount = 0;
        int skippedDuplicate = 0;
        int skippedInsufficient = 0;
        List<CarryForwardResponse.CarryForwardItemResult> results = new ArrayList<>();

        for (Budget original : candidates) {
            if (carryForwardLogRepository.existsByOriginalBudgetIdAndTargetYearAndTargetMonth(
                    original.getId(), targetYear, targetMonth)) {
                skippedDuplicate++;
                results.add(new CarryForwardResponse.CarryForwardItemResult(
                        original.getId(), null, original.getCategoryId(),
                        CarryForwardStatus.SKIPPED_DUPLICATE, "Already processed for target period"));
                continue;
            }

            if (budgetRepository.existsDuplicateInPeriod(
                    userId, original.getCategoryId(), original.getSource(), targetYear, targetMonth, null)) {
                skippedDuplicate++;
                carryForwardLogRepository.save(new BudgetCarryForwardLog(
                        userId, original.getId(), null,
                        sourceMonth, sourceYear, targetMonth, targetYear,
                        CarryForwardStatus.SKIPPED_DUPLICATE, "Target month already has a matching budget"));
                results.add(new CarryForwardResponse.CarryForwardItemResult(
                        original.getId(), null, original.getCategoryId(),
                        CarryForwardStatus.SKIPPED_DUPLICATE, "Target month already has a matching budget"));
                continue;
            }

            BudgetSourceService.SourceBalance balance = budgetSourceService.getSourceBalance(userId, original.getSource());
            long allocated = budgetRepository.sumAllocatedMinorBySourceAndPeriod(
                    userId, original.getSource(), targetYear, targetMonth, null);
            long unallocatedExpenses = Math.max(0L,
                    expenseProvider.getUnallocatedSpentMinorBySource(userId, targetYear, targetMonth, original.getSource()));
            long available = balance.totalMinor() - allocated - unallocatedExpenses;

            if (original.getAmountMinor() > available) {
                skippedInsufficient++;
                String reason = "Insufficient " + original.getSource() + " funds: required "
                        + original.getAmountMinor() + ", available " + Math.max(0L, available);
                carryForwardLogRepository.save(new BudgetCarryForwardLog(
                        userId, original.getId(), null,
                        sourceMonth, sourceYear, targetMonth, targetYear,
                        CarryForwardStatus.SKIPPED_INSUFFICIENT_FUNDS, reason));
                results.add(new CarryForwardResponse.CarryForwardItemResult(
                        original.getId(), null, original.getCategoryId(),
                        CarryForwardStatus.SKIPPED_INSUFFICIENT_FUNDS, reason));
                continue;
            }

            try {
                Budget generated = budgetRepository.saveAndFlush(new Budget(
                        userId,
                        original.getName(),
                        original.getCategoryId(),
                        original.getIconId(),
                        original.getAmountMinor(),
                        balance.currency(),
                        original.getSource(),
                        targetMonth,
                        targetYear,
                        true,
                        original.getId()
                ));

                carryForwardLogRepository.save(new BudgetCarryForwardLog(
                        userId, original.getId(), generated.getId(),
                        sourceMonth, sourceYear, targetMonth, targetYear,
                        CarryForwardStatus.CREATED, null));

                auditLogRepository.save(new BudgetAuditLog(
                        userId, "BUDGET_CARRY_FORWARD_CREATED", generated.getId(),
                        "originalBudgetId=" + original.getId() + ",target=" + targetYear + "-" + targetMonth,
                        MDC.get("requestId")));

                createdCount++;
                results.add(new CarryForwardResponse.CarryForwardItemResult(
                        original.getId(), generated.getId(), original.getCategoryId(),
                        CarryForwardStatus.CREATED, null));
            } catch (DataIntegrityViolationException ex) {
                skippedDuplicate++;
                results.add(new CarryForwardResponse.CarryForwardItemResult(
                        original.getId(), null, original.getCategoryId(),
                        CarryForwardStatus.SKIPPED_DUPLICATE, "Duplicate budget in target period"));
            }
        }

        return new CarryForwardResponse(
                sourceMonth, sourceYear, targetMonth, targetYear,
                createdCount, skippedDuplicate, skippedInsufficient, results);
    }
}
