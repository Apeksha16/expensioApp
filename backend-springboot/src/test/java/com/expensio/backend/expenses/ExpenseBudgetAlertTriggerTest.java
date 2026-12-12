package com.expensio.backend.expenses;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.budgets.service.BudgetAlertService;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.ExpenseParticipant;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.domain.SplitType;
import com.expensio.backend.expenses.dto.CreateExpenseRequest;
import com.expensio.backend.expenses.dto.ExpenseSplitRequest;
import com.expensio.backend.expenses.dto.SplitParticipantRequest;
import com.expensio.backend.expenses.dto.UpdateExpenseRequest;
import com.expensio.backend.expenses.repository.ExpenseAuditLogRepository;
import com.expensio.backend.expenses.repository.ExpenseIdempotencyKeyRepository;
import com.expensio.backend.expenses.repository.ExpenseOutboxEventRepository;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.expenses.service.ExpenseCommandService;
import com.expensio.backend.expenses.service.ExpenseReadService;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.friends.domain.Friendship;
import com.expensio.backend.friends.domain.FriendshipStatus;
import com.expensio.backend.friends.repository.FriendshipRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ExpenseBudgetAlertTriggerTest {

    private static final UUID CREATOR = UUID.randomUUID();
    private static final UUID FRIEND = UUID.randomUUID();
    private static final Clock CLOCK = Clock.fixed(Instant.parse("2026-12-06T06:00:00Z"), ZoneOffset.UTC);

    @Test
    @DisplayName("a shared expense create and delete rechecks the other participant")
    void sharedExpenseRechecksTheOtherUser() {
        Fixture fixture = new Fixture();
        fixture.service.createExpense(CREATOR, new CreateExpenseRequest(
                "Dinner", 10_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 12, 4),
                new ExpenseSplitRequest(SplitType.EXACT_AMOUNT, List.of(
                        new SplitParticipantRequest(CREATOR, 4_000L),
                        new SplitParticipantRequest(FRIEND, 6_000L)
                ))
        ), null);
        assertTrue(fixture.calls.get(0).userIds().contains(FRIEND));

        UUID expenseId = fixture.expenses.get(0).getId();
        fixture.service.deleteExpense(CREATOR, expenseId);
        assertTrue(fixture.calls.get(1).userIds().contains(FRIEND));
        assertEquals(List.of(LocalDate.of(2026, 12, 4)), fixture.calls.get(1).dates());
    }

    @Test
    @DisplayName("changing category, source and month rechecks both months")
    void categorySourceAndMonthChangeRechecksBothMonths() {
        Fixture fixture = new Fixture();
        fixture.service.createExpense(CREATOR, new CreateExpenseRequest(
                "Groceries", 2_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 11, 20), null
        ), null);
        UUID expenseId = fixture.expenses.get(0).getId();
        fixture.service.updateExpense(CREATOR, expenseId, new UpdateExpenseRequest(
                "Groceries", 2_000L, PaymentMode.DEBIT_CARD, "travel", LocalDate.of(2026, 12, 2), null, null
        ));
        Call update = fixture.calls.get(1);
        assertEquals(List.of(LocalDate.of(2026, 11, 20), LocalDate.of(2026, 12, 2)), update.dates());
        assertTrue(update.userIds().contains(CREATOR));
    }

    @Test
    @DisplayName("editing the split of an existing expense rechecks every current and previous participant")
    void splitEditRechecksParticipants() {
        Fixture fixture = new Fixture();
        fixture.service.createExpense(CREATOR, new CreateExpenseRequest(
                "Dinner", 10_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 12, 4),
                new ExpenseSplitRequest(SplitType.EXACT_AMOUNT, List.of(
                        new SplitParticipantRequest(CREATOR, 5_000L),
                        new SplitParticipantRequest(FRIEND, 5_000L)
                ))
        ), null);
        UUID expenseId = fixture.expenses.get(0).getId();
        fixture.service.updateExpense(CREATOR, expenseId, new UpdateExpenseRequest(
                "Dinner", 10_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 12, 4),
                new ExpenseSplitRequest(SplitType.EXACT_AMOUNT, List.of(
                        new SplitParticipantRequest(CREATOR, 2_000L),
                        new SplitParticipantRequest(FRIEND, 8_000L)
                )),
                null
        ));
        assertTrue(fixture.calls.get(1).userIds().contains(FRIEND));
        assertTrue(fixture.calls.get(1).userIds().contains(CREATOR));
    }

    private record Call(List<UUID> userIds, List<LocalDate> dates) {
    }

    private static final class Fixture {
        final List<Budget> budgets = new ArrayList<>();
        final List<Expense> expenses = new ArrayList<>();
        final List<ExpenseParticipant> participants = new ArrayList<>();
        final List<Call> calls = new ArrayList<>();
        final ExpenseCommandService service;

        Fixture() {
            budgets.add(budget(CREATOR, "food", 11));
            budgets.add(budget(CREATOR, "food", 12));
            budgets.add(budget(CREATOR, "travel", 12));
            BudgetAlertService alerts = new BudgetAlertService(null, null, null, null, CLOCK) {
                @Override
                public void onSpendChanged(Collection<UUID> userIds, LocalDate... dates) {
                    calls.add(new Call(List.copyOf(userIds), dates == null ? List.of() : List.of(dates)));
                }
            };
            service = new ExpenseCommandService(
                    proxy(ExpenseRepository.class),
                    proxy(ExpenseParticipantRepository.class),
                    proxy(ExpenseIdempotencyKeyRepository.class),
                    proxy(ExpenseAuditLogRepository.class),
                    proxy(ExpenseOutboxEventRepository.class),
                    proxy(BudgetRepository.class),
                    proxy(FriendshipRepository.class),
                    new ExpenseReadService(null, null, null, null, new ExpensesProperties(), new BudgetsProperties()) {
                        @Override
                        public com.expensio.backend.expenses.dto.ExpenseItemDto toItemDto(UUID viewerUserId, Expense expense, List<ExpenseParticipant> participants) {
                            return null;
                        }
                    },
                    new ExpensesProperties(),
                    new FriendsRateLimiter(),
                    CLOCK
            );
            service.setBudgetAlertService(alerts);
        }

        private Budget budget(UUID userId, String category, int month) {
            Budget budget = new Budget(userId, category, category, category, 50_000L, "INR", BudgetSource.INCOME, month, 2026, false, null);
            budget.setId(UUID.randomUUID());
            return budget;
        }

        @SuppressWarnings("unchecked")
        private <T> T proxy(Class<T> type) {
            return (T) Proxy.newProxyInstance(type.getClassLoader(), new Class<?>[]{type}, (proxy, method, args) -> switch (method.getName()) {
                case "saveAndFlush", "save" -> {
                    Object entity = args[0];
                    if (entity instanceof Expense expense) {
                        if (expense.getId() == null) {
                            expense.setId(UUID.randomUUID());
                        }
                        if (!expenses.contains(expense)) {
                            expenses.add(expense);
                        }
                    }
                    if (entity instanceof ExpenseParticipant participant) {
                        if (participant.getId() == null) {
                            participant.setId(UUID.randomUUID());
                        }
                        if (!participants.contains(participant)) {
                            participants.add(participant);
                        }
                    }
                    yield entity;
                }
                case "findById", "findByIdAndDeletedAtIsNull" -> expenses.stream()
                        .filter(expense -> expense.getId().equals(args[0]))
                        .filter(expense -> !method.getName().contains("Deleted") || !expense.isDeleted())
                        .findFirst();
                case "findByExpenseId" -> participants.stream()
                        .filter(participant -> participant.getExpenseId().equals(args[0]))
                        .toList();
                case "deleteByExpenseId" -> {
                    participants.removeIf(participant -> participant.getExpenseId().equals(args[0]));
                    yield 1;
                }
                case "findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc" -> budgets.stream()
                        .filter(budget -> budget.getUserId().equals(args[0])
                                && budget.getYear() == (Integer) args[1]
                                && budget.getMonth() == (Integer) args[2])
                        .toList();
                case "findBetween" -> Optional.of(new Friendship(CREATOR, FRIEND, FriendshipStatus.ACCEPTED));
                case "hasSettledShares" -> false;
                default -> defaultValue(method.getReturnType());
            });
        }

        private static Object defaultValue(Class<?> type) {
            if (type.equals(Optional.class)) return Optional.empty();
            if (type.equals(boolean.class)) return false;
            if (type.equals(int.class)) return 0;
            if (type.equals(long.class)) return 0L;
            if (List.class.isAssignableFrom(type)) return List.of();
            return null;
        }
    }
}
