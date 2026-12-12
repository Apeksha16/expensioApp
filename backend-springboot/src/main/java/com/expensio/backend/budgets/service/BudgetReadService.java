package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.dto.*;
import com.expensio.backend.budgets.exception.BudgetApiException;
import com.expensio.backend.budgets.exception.BudgetErrorCode;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.repository.BudgetRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.YearMonth;
import java.util.List;
import java.util.Map;
import java.util.UUID;

@Service
@Transactional(readOnly = true)
public class BudgetReadService {

    private static final List<BudgetCategoryDto> PREDEFINED_CATEGORIES = List.of(
            new BudgetCategoryDto("food", "Food", "food"),
            new BudgetCategoryDto("groceries", "Groceries", "groceries"),
            new BudgetCategoryDto("shopping", "Shopping", "shopping"),
            new BudgetCategoryDto("travel", "Travel", "travel"),
            new BudgetCategoryDto("transport", "Transport", "transport"),
            new BudgetCategoryDto("entertainment", "Entertainment", "entertainment"),
            new BudgetCategoryDto("healthcare", "Healthcare", "healthcare"),
            new BudgetCategoryDto("education", "Education", "education"),
            new BudgetCategoryDto("bills", "Bills", "bills"),
            new BudgetCategoryDto("rent", "Rent", "rent"),
            new BudgetCategoryDto("personal_care", "Personal Care", "personal_care"),
            new BudgetCategoryDto("fitness", "Fitness", "fitness"),
            new BudgetCategoryDto("pets", "Pets", "pets"),
            new BudgetCategoryDto("gifts", "Gifts", "gifts"),
            new BudgetCategoryDto("subscriptions", "Subscriptions", "subscriptions"),
            new BudgetCategoryDto("cafe", "Cafe", "cafe"),
            new BudgetCategoryDto("fuel", "Fuel", "fuel"),
            new BudgetCategoryDto("kids", "Kids", "kids"),
            new BudgetCategoryDto("insurance", "Insurance", "insurance"),
            new BudgetCategoryDto("savings", "Savings", "savings"),
            new BudgetCategoryDto("charity", "Charity", "charity"),
            new BudgetCategoryDto("utilities", "Utilities", "utilities"),
            new BudgetCategoryDto("phone", "Phone", "phone"),
            new BudgetCategoryDto("clothing", "Clothing", "clothing")
    );

    private final BudgetRepository budgetRepository;
    private final BudgetSourceService budgetSourceService;
    private final BudgetExpenseProvider expenseProvider;
    private final BudgetsProperties properties;
    private final Clock clock;

    public BudgetReadService(
            BudgetRepository budgetRepository,
            BudgetSourceService budgetSourceService,
            BudgetExpenseProvider expenseProvider,
            BudgetsProperties properties,
            Clock clock) {
        this.budgetRepository = budgetRepository;
        this.budgetSourceService = budgetSourceService;
        this.expenseProvider = expenseProvider;
        this.properties = properties;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    public BudgetsMonthResponse getBudgetsForMonth(UUID userId, Integer monthParam, Integer yearParam) {
        YearMonth current = YearMonth.now(clock);
        int month = monthParam != null ? monthParam : current.getMonthValue();
        int year = yearParam != null ? yearParam : current.getYear();
        validatePeriod(month, year);

        List<Budget> entities = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(userId, year, month);
        Map<UUID, Long> spentByBudget = expenseProvider.getSpentMinorByBudget(userId, year, month);

        long incomeAllocated = 0L;
        long incomeSpentOnBudgets = 0L;
        long cashAllocated = 0L;
        long cashSpentOnBudgets = 0L;

        List<BudgetItemDto> items = new java.util.ArrayList<>(entities.size());
        for (Budget b : entities) {
            long spent = Math.max(0L, spentByBudget.getOrDefault(b.getId(), 0L));
            if (b.getSource() == BudgetSource.INCOME) {
                incomeAllocated += b.getAmountMinor();
                incomeSpentOnBudgets += spent;
            } else {
                cashAllocated += b.getAmountMinor();
                cashSpentOnBudgets += spent;
            }
            items.add(toBudgetItemDto(b, spent));
        }

        long incomeUnallocatedExpenses = Math.max(0L,
                expenseProvider.getUnallocatedSpentMinorBySource(userId, year, month, BudgetSource.INCOME));
        long cashUnallocatedExpenses = Math.max(0L,
                expenseProvider.getUnallocatedSpentMinorBySource(userId, year, month, BudgetSource.CASH));

        BudgetSourceService.SourceBalance incomeBalance = budgetSourceService.getSourceBalance(userId, BudgetSource.INCOME);
        BudgetSourceService.SourceBalance cashBalance = budgetSourceService.getSourceBalance(userId, BudgetSource.CASH);

        long incomeUnallocatedAmount = incomeBalance.totalMinor() - incomeAllocated - incomeUnallocatedExpenses;
        long cashUnallocatedAmount = cashBalance.totalMinor() - cashAllocated - cashUnallocatedExpenses;

        SourceSummaryDto incomeSummary = new SourceSummaryDto(
                BudgetSource.INCOME,
                incomeBalance.configured(),
                incomeBalance.totalMinor(),
                incomeAllocated,
                incomeSpentOnBudgets,
                incomeUnallocatedExpenses,
                incomeUnallocatedAmount,
                incomeBalance.currency()
        );

        SourceSummaryDto cashSummary = new SourceSummaryDto(
                BudgetSource.CASH,
                cashBalance.configured(),
                cashBalance.totalMinor(),
                cashAllocated,
                cashSpentOnBudgets,
                cashUnallocatedExpenses,
                cashUnallocatedAmount,
                cashBalance.currency()
        );

        String primaryCurrency = incomeBalance.configured() ? incomeBalance.currency() : cashBalance.currency();
        OthersSummaryDto others = new OthersSummaryDto(
                "others",
                "Others",
                properties.getDefaultIconId(),
                incomeUnallocatedExpenses,
                cashUnallocatedExpenses,
                incomeUnallocatedExpenses + cashUnallocatedExpenses,
                primaryCurrency
        );

        CombinedBudgetOverviewDto combined = new CombinedBudgetOverviewDto(
                incomeBalance.totalMinor() + cashBalance.totalMinor(),
                incomeAllocated + cashAllocated,
                incomeSpentOnBudgets + cashSpentOnBudgets,
                incomeUnallocatedExpenses + cashUnallocatedExpenses,
                incomeUnallocatedAmount + cashUnallocatedAmount,
                primaryCurrency
        );

        return new BudgetsMonthResponse(month, year, items, others, incomeSummary, cashSummary, combined);
    }

    public BudgetMetadataResponse getMetadata() {
        return new BudgetMetadataResponse(
                PREDEFINED_CATEGORIES,
                List.copyOf(properties.getIconAllowlist()),
                List.copyOf(properties.getReservedCategories()),
                properties.getDefaultIconId()
        );
    }

    public BudgetItemDto toBudgetItemDto(Budget b, long spentMinor) {
        long allocated = b.getAmountMinor();
        long remaining = allocated - spentMinor;
        long overspent = Math.max(0L, spentMinor - allocated);
        double progressPercent = allocated > 0 ? Math.round((spentMinor * 10000.0) / allocated) / 100.0 : 0.0;
        double visualFillPercent = Math.min(100.0, progressPercent);

        BudgetStatus status;
        if (spentMinor > allocated) {
            status = BudgetStatus.OVERSPENT;
        } else if (spentMinor == allocated) {
            status = BudgetStatus.EXHAUSTED;
        } else if (progressPercent >= properties.getNearLimitThresholdPercent()) {
            status = BudgetStatus.NEAR_LIMIT;
        } else {
            status = BudgetStatus.WITHIN_BUDGET;
        }

        BudgetPace.Result pace = BudgetPace.compute(
                allocated,
                spentMinor,
                YearMonth.of(b.getYear(), b.getMonth()),
                BudgetPace.today(clock)
        );

        return new BudgetItemDto(
                b.getId(),
                b.getName(),
                b.getCategoryId(),
                b.getIconId(),
                allocated,
                spentMinor,
                remaining,
                overspent,
                progressPercent,
                visualFillPercent,
                status,
                b.getCurrency(),
                b.getSource(),
                b.getMonth(),
                b.getYear(),
                b.isCarryForward(),
                b.getOriginalBudgetId(),
                b.getCreatedAt(),
                b.getUpdatedAt(),
                pace.percentUsed(),
                pace.daysLeft(),
                pace.safeToSpendMinorPerDay(),
                pace.projectedSpendMinor(),
                pace.paceStatus()
        );
    }

    public List<AllocatedExpenseDto> listAllocated(UUID userId, UUID budgetId) {
        Budget budget = budgetRepository.findById(budgetId)
                .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND));
        if (budget.getUserId() == null || !budget.getUserId().equals(userId)) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND);
        }
        return expenseProvider.listAllocatedExpenses(userId, budgetId);
    }

    public List<UnallocatedExpenseDto> listUnallocated(UUID userId, Integer monthParam, Integer yearParam, BudgetSource source) {
        YearMonth current = YearMonth.now(clock);
        int month = monthParam != null ? monthParam : current.getMonthValue();
        int year = yearParam != null ? yearParam : current.getYear();
        validatePeriod(month, year);
        return expenseProvider.listUnallocatedExpenses(userId, year, month, source);
    }

    public static void validatePeriod(int month, int year) {
        if (month < 1 || month > 12 || year < 2000 || year > 2100) {
            throw new BudgetApiException(
                    BudgetErrorCode.INVALID_MONTH_YEAR,
                    "Month must be 1-12 and year must be 2000-2100",
                    Map.of("month", "must be 1-12", "year", "must be 2000-2100")
            );
        }
    }
}
