package com.expensio.backend.expenses;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.controller.ExpenseController;
import com.expensio.backend.expenses.domain.*;
import com.expensio.backend.expenses.policy.DefaultExpenseSettlementPolicy;
import com.expensio.backend.expenses.policy.ExpensesBudgetExpenseProvider;
import com.expensio.backend.expenses.repository.*;
import com.expensio.backend.expenses.service.ExpenseCommandService;
import com.expensio.backend.expenses.service.ExpenseReadService;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.friends.domain.Friendship;
import com.expensio.backend.friends.domain.FriendshipStatus;
import com.expensio.backend.friends.repository.FriendshipRepository;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExpensesUpdateDeleteAndBudgetIntegrationTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Expense> expenses = new ConcurrentHashMap<>();
    private final List<ExpenseParticipant> participants = new ArrayList<>();
    private final List<ExpenseIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<ExpenseAuditLog> auditLogs = new ArrayList<>();
    private final List<ExpenseOutboxEvent> outboxEvents = new ArrayList<>();
    private final List<Budget> budgets = new ArrayList<>();
    private final List<Friendship> friendships = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);

    private Budget foodIncomeBudget;
    private ExpensesBudgetExpenseProvider budgetExpenseProvider;
    private ExpensesProperties expensesProperties;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        expenses.clear();
        participants.clear();
        idempotencyKeys.clear();
        auditLogs.clear();
        outboxEvents.clear();
        budgets.clear();
        friendships.clear();
        activeCaller.set(USER_A);

        seedUser(USER_A, "Alice");
        seedUser(USER_B, "Bob");
        friendships.add(new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED));

        foodIncomeBudget = new Budget(USER_A, "Food", "food", "food", 500_000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        foodIncomeBudget.setId(UUID.randomUUID());
        budgets.add(foodIncomeBudget);

        Clock fixedClock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        expensesProperties = new ExpensesProperties();
        expensesProperties.setMutationsPerMinute(10);
        BudgetsProperties budgetsProperties = new BudgetsProperties();

        ExpenseRepository expenseRepo = expenseRepoProxy();
        ExpenseParticipantRepository participantRepo = participantRepoProxy();
        BudgetRepository budgetRepo = budgetRepoProxy();
        UserRepository userRepo = userRepoProxy();

        budgetExpenseProvider = new ExpensesBudgetExpenseProvider(expenseRepo, participantRepo, budgetRepo, expensesProperties);

        ExpenseReadService readService = new ExpenseReadService(
                expenseRepo, participantRepo, budgetRepo, userRepo, expensesProperties, budgetsProperties, fixedClock);
        ExpenseCommandService commandService = new ExpenseCommandService(
                expenseRepo,
                participantRepo,
                idempotencyRepoProxy(),
                auditRepoProxy(),
                outboxRepoProxy(),
                budgetRepo,
                friendshipRepoProxy(),
                readService,
                new DefaultExpenseSettlementPolicy(participantRepo),
                expensesProperties,
                new FriendsRateLimiter(),
                fixedClock
        );

        HandlerMethodArgumentResolver principalResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                        && UserPrincipal.class.isAssignableFrom(parameter.getParameterType());
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                          NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                return new UserPrincipal(activeCaller.get());
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(new ExpenseController(readService, commandService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("PUT /v1/expenses/{id} enforces creator ownership, version conflict, and settlement guard")
    void updateExpense_EnforcesOwnershipVersionAndSettlements() throws Exception {
        Expense split = seedExpense(USER_A, "Dinner", 20_000L, PaymentMode.DEBIT_CARD, "food", LocalDate.of(2026, 11, 15), true);
        participants.add(new ExpenseParticipant(split.getId(), USER_A, 10_000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));
        participants.add(new ExpenseParticipant(split.getId(), USER_B, 10_000L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED));

        // Non-creator (Bob) gets 403 EXPENSE_NOT_OWNER
        activeCaller.set(USER_B);
        mockMvc.perform(put("/v1/expenses/" + split.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Hacked",
                                  "amountMinor": 20000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "others",
                                  "expenseDate": "2026-11-15"
                                }
                                """))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("EXPENSE_NOT_OWNER"));

        // Stale version gets 409 VERSION_CONFLICT
        activeCaller.set(USER_A);
        mockMvc.perform(put("/v1/expenses/" + split.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Dinner Updated",
                                  "amountMinor": 25000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-15",
                                  "version": 99
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("VERSION_CONFLICT"));

        // Valid update succeeds and increments version
        mockMvc.perform(put("/v1/expenses/" + split.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Dinner Updated",
                                  "amountMinor": 30000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-15",
                                  "version": 0,
                                  "split": {
                                    "splitType": "EQUAL",
                                    "participants": [
                                      { "userId": "%s" },
                                      { "userId": "%s" }
                                    ]
                                  }
                                }
                                """.formatted(USER_A, USER_B)))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Dinner Updated"))
                .andExpect(jsonPath("$.userShareMinor").value(15000))
                .andExpect(jsonPath("$.version").value(1));

        assertThat(auditLogs).anyMatch(l -> "SPLIT_EXPENSE_UPDATED".equals(l.getAction()));
        assertThat(outboxEvents).anyMatch(e -> "SPLIT_EXPENSE_UPDATED".equals(e.getEventType()));

        // Settled share blocks edit and delete
        participants.stream()
                .filter(p -> p.getUserId().equals(USER_B))
                .findFirst()
                .orElseThrow()
                .setSettlementStatus(SettlementStatus.SETTLED);

        mockMvc.perform(put("/v1/expenses/" + split.getId())
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Blocked",
                                  "amountMinor": 30000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-15",
                                  "version": 1
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXPENSE_HAS_SETTLEMENTS"));

        mockMvc.perform(delete("/v1/expenses/" + split.getId()))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("EXPENSE_HAS_SETTLEMENTS"));
    }

    @Test
    @DisplayName("DELETE /v1/expenses/{id} soft-deletes idempotently and ExpensesBudgetExpenseProvider computes live budget spend")
    void deleteAndBudgetIntegration_WorkTogether() throws Exception {
        // Personal INCOME food expense -> matches foodIncomeBudget (50,000)
        Expense e1 = seedExpense(USER_A, "Groceries", 50_000L, PaymentMode.DEBIT_CARD, "food", LocalDate.of(2026, 11, 10), false);
        // Personal CASH food expense -> no CASH food budget -> unallocated CASH Others (12,000)
        seedExpense(USER_A, "Street Food", 12_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 11, 11), false);
        // Split expense created by Bob (CREDIT_CARD -> INCOME), Alice share = 8,000 -> unallocated INCOME Others
        Expense bobSplit = seedExpense(USER_B, "Taxi", 16_000L, PaymentMode.CREDIT_CARD, "food", LocalDate.of(2026, 11, 12), true);
        participants.add(new ExpenseParticipant(bobSplit.getId(), USER_B, 8_000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));
        participants.add(new ExpenseParticipant(bobSplit.getId(), USER_A, 8_000L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED));

        Map<UUID, Long> spent = budgetExpenseProvider.getSpentMinorByBudget(USER_A, 2026, 11);
        assertThat(spent.get(foodIncomeBudget.getId())).isEqualTo(50_000L);
        assertThat(budgetExpenseProvider.getUnallocatedSpentMinorBySource(USER_A, 2026, 11, BudgetSource.CASH)).isEqualTo(12_000L);
        assertThat(budgetExpenseProvider.getUnallocatedSpentMinorBySource(USER_A, 2026, 11, BudgetSource.INCOME)).isEqualTo(8_000L);

        // Soft delete e1 -> budget spent drops to 0, repeat delete is idempotent 204
        mockMvc.perform(delete("/v1/expenses/" + e1.getId()))
                .andExpect(status().isNoContent());
        mockMvc.perform(delete("/v1/expenses/" + e1.getId()))
                .andExpect(status().isNoContent());

        assertThat(expenses.get(e1.getId()).isDeleted()).isTrue();
        assertThat(auditLogs).anyMatch(l -> "EXPENSE_DELETED".equals(l.getAction()));
        assertThat(budgetExpenseProvider.getSpentMinorByBudget(USER_A, 2026, 11)).isEmpty();
    }

    private void seedUser(UUID id, String name) {
        User u = new User(null, name.toLowerCase() + "@example.com", name);
        u.setId(id);
        users.put(id, u);
    }

    private Expense seedExpense(
            UUID creatorUserId,
            String name,
            long amountMinor,
            PaymentMode mode,
            String categoryId,
            LocalDate date,
            boolean split) {
        Expense e = new Expense(creatorUserId, name, amountMinor, "INR", mode, categoryId, date, split);
        e.setId(UUID.randomUUID());
        e.onCreate();
        expenses.put(e.getId(), e);
        return e;
    }

    private ExpenseRepository expenseRepoProxy() {
        return (ExpenseRepository) Proxy.newProxyInstance(
                ExpenseRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        Expense e = (Expense) args[0];
                        if (e.getId() == null) {
                            e.setId(UUID.randomUUID());
                        }
                        e.onCreate();
                        expenses.put(e.getId(), e);
                        yield e;
                    }
                    case "findById" -> Optional.ofNullable(expenses.get(args[0]));
                    case "findByIdAndDeletedAtIsNull" -> Optional.ofNullable(expenses.get(args[0]))
                            .filter(e -> !e.isDeleted());
                    case "findAllVisibleForMonth" -> {
                        UUID uid = (UUID) args[0];
                        LocalDate start = (LocalDate) args[1];
                        LocalDate end = (LocalDate) args[2];
                        yield expenses.values().stream()
                                .filter(e -> !e.isDeleted() && !e.getExpenseDate().isBefore(start) && !e.getExpenseDate().isAfter(end))
                                .filter(e -> e.getCreatorUserId().equals(uid)
                                        || participants.stream().anyMatch(p -> p.getExpenseId().equals(e.getId()) && p.getUserId().equals(uid)))
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseRepository method: " + method.getName());
                });
    }

    private ExpenseParticipantRepository participantRepoProxy() {
        return (ExpenseParticipantRepository) Proxy.newProxyInstance(
                ExpenseParticipantRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseParticipantRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        ExpenseParticipant p = (ExpenseParticipant) args[0];
                        if (p.getId() == null) {
                            p.setId(UUID.randomUUID());
                        }
                        participants.add(p);
                        yield p;
                    }
                    case "findByExpenseId" -> {
                        UUID expenseId = (UUID) args[0];
                        yield participants.stream().filter(p -> p.getExpenseId().equals(expenseId)).toList();
                    }
                    case "findByExpenseIdIn" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        yield participants.stream().filter(p -> ids.contains(p.getExpenseId())).toList();
                    }
                    case "deleteByExpenseId" -> {
                        UUID expenseId = (UUID) args[0];
                        participants.removeIf(p -> p.getExpenseId().equals(expenseId));
                        yield null;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseParticipantRepository method: " + method.getName());
                });
    }

    private ExpenseIdempotencyKeyRepository idempotencyRepoProxy() {
        return (ExpenseIdempotencyKeyRepository) Proxy.newProxyInstance(
                ExpenseIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseIdempotencyKeyRepository.class},
                (proxy, method, args) -> Optional.empty());
    }

    private ExpenseAuditLogRepository auditRepoProxy() {
        return (ExpenseAuditLogRepository) Proxy.newProxyInstance(
                ExpenseAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        ExpenseAuditLog log = (ExpenseAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException("Unimplemented ExpenseAuditLogRepository method: " + method.getName());
                });
    }

    private ExpenseOutboxEventRepository outboxRepoProxy() {
        return (ExpenseOutboxEventRepository) Proxy.newProxyInstance(
                ExpenseOutboxEventRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseOutboxEventRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        ExpenseOutboxEvent evt = (ExpenseOutboxEvent) args[0];
                        outboxEvents.add(evt);
                        return evt;
                    }
                    throw new UnsupportedOperationException("Unimplemented ExpenseOutboxEventRepository method: " + method.getName());
                });
    }

    private BudgetRepository budgetRepoProxy() {
        return (BudgetRepository) Proxy.newProxyInstance(
                BudgetRepository.class.getClassLoader(),
                new Class<?>[]{BudgetRepository.class},
                (proxy, method, args) -> {
                    if ("findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc".equals(method.getName())) {
                        UUID uid = (UUID) args[0];
                        int year = (Integer) args[1];
                        int month = (Integer) args[2];
                        return budgets.stream()
                                .filter(b -> b.getUserId().equals(uid) && b.getYear() == year && b.getMonth() == month)
                                .toList();
                    }
                    throw new UnsupportedOperationException("Unimplemented BudgetRepository method: " + method.getName());
                });
    }

    private FriendshipRepository friendshipRepoProxy() {
        return (FriendshipRepository) Proxy.newProxyInstance(
                FriendshipRepository.class.getClassLoader(),
                new Class<?>[]{FriendshipRepository.class},
                (proxy, method, args) -> {
                    if ("findBetween".equals(method.getName())) {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        return friendships.stream()
                                .filter(f -> (f.getRequesterId().equals(a) && f.getAddresseeId().equals(b))
                                        || (f.getRequesterId().equals(b) && f.getAddresseeId().equals(a)))
                                .findFirst();
                    }
                    throw new UnsupportedOperationException("Unimplemented FriendshipRepository method: " + method.getName());
                });
    }

    private UserRepository userRepoProxy() {
        return (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> {
                    if ("findAllById".equals(method.getName())) {
                        @SuppressWarnings("unchecked")
                        Iterable<UUID> ids = (Iterable<UUID>) args[0];
                        List<User> found = new ArrayList<>();
                        for (UUID id : ids) {
                            User u = users.get(id);
                            if (u != null) {
                                found.add(u);
                            }
                        }
                        return found;
                    }
                    throw new UnsupportedOperationException("Unimplemented UserRepository method: " + method.getName());
                });
    }
}
