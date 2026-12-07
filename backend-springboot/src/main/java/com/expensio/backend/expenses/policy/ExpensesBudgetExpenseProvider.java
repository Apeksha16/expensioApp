package com.expensio.backend.expenses.policy;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.dto.AllocatedExpenseDto;
import com.expensio.backend.budgets.dto.UnallocatedExpenseDto;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.ExpenseParticipant;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.YearMonth;
import java.util.*;

@Service
@Primary
public class ExpensesBudgetExpenseProvider implements BudgetExpenseProvider {

    private final ExpenseRepository expenseRepository;
    private final ExpenseParticipantRepository participantRepository;
    private final BudgetRepository budgetRepository;
    private final ExpensesProperties expensesProperties;

    public ExpensesBudgetExpenseProvider(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            BudgetRepository budgetRepository,
            ExpensesProperties expensesProperties) {
        this.expenseRepository = expenseRepository;
        this.participantRepository = participantRepository;
        this.budgetRepository = budgetRepository;
        this.expensesProperties = expensesProperties;
    }

    @Override
    @Transactional(readOnly = true)
    public Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month) {
        YearMonth ym = YearMonth.of(year, month);
        List<Budget> budgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(userId, year, month);
        if (budgets.isEmpty()) {
            return Map.of();
        }

        List<Expense> expenses = expenseRepository.findAllVisibleForMonth(userId, ym.atDay(1), ym.atEndOfMonth());
        if (expenses.isEmpty()) {
            return Map.of();
        }

        Set<UUID> validBudgetIds = new HashSet<>();
        Map<BudgetKey, UUID> budgetIdByKey = new HashMap<>();
        for (Budget b : budgets) {
            validBudgetIds.add(b.getId());
            budgetIdByKey.putIfAbsent(
                    new BudgetKey(b.getCategoryId().toLowerCase(Locale.ROOT), b.getSource()),
                    b.getId()
            );
        }

        Map<UUID, ExpenseParticipant> userParticipants = loadUserParticipants(userId, expenses);
        Map<UUID, Long> spentByBudget = new HashMap<>();

        for (Expense e : expenses) {
            ExpenseParticipant participant = userParticipants.get(e.getId());
            if (e.getCreatorUserId().equals(userId)) {
                BudgetSource derivedSource = expensesProperties.resolveBudgetSource(e.getPaymentMode());
                UUID budgetId = budgetIdByKey.get(new BudgetKey(e.getCategoryId().toLowerCase(Locale.ROOT), derivedSource));
                if (budgetId != null) {
                    long share = participant != null && participant.getShareMinor() != null ? participant.getShareMinor() : 0L;
                    long ownSpent = e.isSplit() ? share : (e.getAmountMinor() == null ? 0L : e.getAmountMinor());
                    spentByBudget.merge(budgetId, ownSpent, Long::sum);
                }
            } else if (participant != null && participant.getAssignedBudgetId() != null
                    && validBudgetIds.contains(participant.getAssignedBudgetId())) {
                long assignedShare = participant.getShareMinor() == null ? 0L : participant.getShareMinor();
                spentByBudget.merge(participant.getAssignedBudgetId(), assignedShare, Long::sum);
            }
        }

        return spentByBudget;
    }

    @Override
    @Transactional(readOnly = true)
    public long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source) {
        YearMonth ym = YearMonth.of(year, month);
        List<Expense> expenses = expenseRepository.findAllVisibleForMonth(userId, ym.atDay(1), ym.atEndOfMonth());
        if (expenses.isEmpty()) {
            return 0L;
        }

        List<Budget> budgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(userId, year, month);
        Set<UUID> validBudgetIds = new HashSet<>();
        Set<BudgetKey> allocatedKeys = new HashSet<>();
        for (Budget b : budgets) {
            validBudgetIds.add(b.getId());
            allocatedKeys.add(new BudgetKey(b.getCategoryId().toLowerCase(Locale.ROOT), b.getSource()));
        }

        Map<UUID, ExpenseParticipant> userParticipants = loadUserParticipants(userId, expenses);
        long unallocated = 0L;

        for (Expense e : expenses) {
            BudgetSource derivedSource = expensesProperties.resolveBudgetSource(e.getPaymentMode());
            if (derivedSource != source) {
                continue;
            }
            ExpenseParticipant participant = userParticipants.get(e.getId());
            boolean isCreator = e.getCreatorUserId().equals(userId);
            boolean matchedByCreatorBudget = isCreator
                    && allocatedKeys.contains(new BudgetKey(e.getCategoryId().toLowerCase(Locale.ROOT), derivedSource));
            boolean matchedByAssignedBudget = !isCreator
                    && participant != null
                    && participant.getAssignedBudgetId() != null
                    && validBudgetIds.contains(participant.getAssignedBudgetId());

            if (!matchedByCreatorBudget && !matchedByAssignedBudget) {
                unallocated += e.isSplit()
                        ? (participant != null ? participant.getShareMinor() : 0L)
                        : e.getAmountMinor();
            }
        }

        return unallocated;
    }

    @Override
    @Transactional(readOnly = true)
    public List<UnallocatedExpenseDto> listUnallocatedExpenses(UUID userId, int year, int month, BudgetSource source) {
        YearMonth ym = YearMonth.of(year, month);
        List<Expense> expenses = expenseRepository.findAllVisibleForMonth(userId, ym.atDay(1), ym.atEndOfMonth());
        if (expenses.isEmpty()) {
            return List.of();
        }

        List<Budget> budgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(userId, year, month);
        Set<UUID> validBudgetIds = new HashSet<>();
        Set<BudgetKey> allocatedKeys = new HashSet<>();
        for (Budget b : budgets) {
            validBudgetIds.add(b.getId());
            allocatedKeys.add(new BudgetKey(b.getCategoryId().toLowerCase(Locale.ROOT), b.getSource()));
        }

        Map<UUID, ExpenseParticipant> userParticipants = loadUserParticipants(userId, expenses);
        List<UnallocatedExpenseDto> rows = new ArrayList<>();
        for (Expense e : expenses) {
            BudgetSource derivedSource = expensesProperties.resolveBudgetSource(e.getPaymentMode());
            if (source != null && derivedSource != source) {
                continue;
            }
            ExpenseParticipant participant = userParticipants.get(e.getId());
            boolean isCreator = e.getCreatorUserId().equals(userId);
            boolean matchedByCreatorBudget = isCreator
                    && allocatedKeys.contains(new BudgetKey(e.getCategoryId().toLowerCase(Locale.ROOT), derivedSource));
            boolean matchedByAssignedBudget = !isCreator
                    && participant != null
                    && participant.getAssignedBudgetId() != null
                    && validBudgetIds.contains(participant.getAssignedBudgetId());
            if (matchedByCreatorBudget || matchedByAssignedBudget) {
                continue;
            }
            long amount = e.isSplit()
                    ? (participant != null ? participant.getShareMinor() : 0L)
                    : e.getAmountMinor();
            if (amount <= 0L) {
                continue;
            }
            rows.add(new UnallocatedExpenseDto(
                    e.getId(),
                    e.getName(),
                    e.getCategoryId(),
                    amount,
                    derivedSource,
                    e.getExpenseDate()
            ));
        }
        return rows;
    }

    @Override
    @Transactional(readOnly = true)
    public List<AllocatedExpenseDto> listAllocatedExpenses(UUID userId, UUID budgetId) {
        Budget budget = budgetRepository.findById(budgetId).orElse(null);
        if (budget == null || budget.getUserId() == null || !budget.getUserId().equals(userId)) {
            return List.of();
        }

        YearMonth ym = YearMonth.of(budget.getYear(), budget.getMonth());
        List<Expense> expenses = expenseRepository.findAllVisibleForMonth(userId, ym.atDay(1), ym.atEndOfMonth());
        if (expenses.isEmpty()) {
            return List.of();
        }

        String categoryId = budget.getCategoryId() == null ? "" : budget.getCategoryId().toLowerCase(Locale.ROOT);
        BudgetKey key = new BudgetKey(categoryId, budget.getSource());
        Map<UUID, ExpenseParticipant> userParticipants = loadUserParticipants(userId, expenses);
        List<AllocatedExpenseDto> rows = new ArrayList<>();

        for (Expense expense : expenses) {
            ExpenseParticipant participant = userParticipants.get(expense.getId());
            boolean creator = expense.getCreatorUserId().equals(userId);
            long amount = 0L;
            boolean matched = false;
            BudgetSource source = budget.getSource();
            if (creator) {
                source = expensesProperties.resolveBudgetSource(expense.getPaymentMode());
                String expenseCategory = expense.getCategoryId() == null ? "" : expense.getCategoryId().toLowerCase(Locale.ROOT);
                if (key.equals(new BudgetKey(expenseCategory, source))) {
                    long share = participant != null && participant.getShareMinor() != null ? participant.getShareMinor() : 0L;
                    amount = expense.isSplit() ? share : (expense.getAmountMinor() == null ? 0L : expense.getAmountMinor());
                    matched = true;
                }
            } else if (participant != null && budgetId.equals(participant.getAssignedBudgetId())) {
                amount = participant.getShareMinor() == null ? 0L : participant.getShareMinor();
                matched = true;
            }
            if (!matched || amount <= 0L) {
                continue;
            }
            rows.add(new AllocatedExpenseDto(
                    expense.getId(),
                    expense.getName(),
                    expense.getCategoryId(),
                    amount,
                    source,
                    expense.getExpenseDate()
            ));
        }

        rows.sort(Comparator
                .comparing(AllocatedExpenseDto::expenseDate, Comparator.nullsLast(Comparator.reverseOrder()))
                .thenComparing(row -> row.name() == null ? "" : row.name(), String.CASE_INSENSITIVE_ORDER));
        return rows;
    }

    @Override
    @Transactional
    public boolean assignParticipantShareToBudget(UUID userId, UUID expenseId, UUID budgetId) {
        Optional<ExpenseParticipant> participantOpt = participantRepository.findByExpenseIdAndUserId(expenseId, userId);
        if (participantOpt.isEmpty()) {
            return false;
        }
        ExpenseParticipant participant = participantOpt.get();
        participant.setAssignedBudgetId(budgetId);
        participantRepository.save(participant);
        return true;
    }

    private Map<UUID, ExpenseParticipant> loadUserParticipants(UUID userId, List<Expense> expenses) {
        List<UUID> splitIds = expenses.stream().filter(Expense::isSplit).map(Expense::getId).toList();
        if (splitIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, ExpenseParticipant> map = new HashMap<>();
        for (ExpenseParticipant p : participantRepository.findByExpenseIdIn(splitIds)) {
            if (p.getUserId().equals(userId)) {
                map.put(p.getExpenseId(), p);
            }
        }
        return map;
    }

    private record BudgetKey(String categoryId, BudgetSource source) {
    }
}
