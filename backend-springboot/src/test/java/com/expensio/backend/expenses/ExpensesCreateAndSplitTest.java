package com.expensio.backend.expenses;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.controller.ExpenseController;
import com.expensio.backend.expenses.domain.*;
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
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExpensesCreateAndSplitTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID USER_C = UUID.fromString("cccccccc-cccc-cccc-cccc-cccccccccccc");
    private static final UUID STRANGER = UUID.fromString("dddddddd-dddd-dddd-dddd-dddddddddddd");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Expense> expenses = new ConcurrentHashMap<>();
    private final List<ExpenseParticipant> participants = new ArrayList<>();
    private final List<ExpenseIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<ExpenseAuditLog> auditLogs = new ArrayList<>();
    private final List<ExpenseOutboxEvent> outboxEvents = new ArrayList<>();
    private final List<Budget> budgets = new ArrayList<>();
    private final List<Friendship> friendships = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
    private final ObjectMapper objectMapper = new ObjectMapper();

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
        seedUser(USER_C, "Charlie");
        seedUser(STRANGER, "Stranger");

        Budget foodBudget = new Budget(USER_A, "Food", "food", "food", 500_000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        foodBudget.setId(UUID.randomUUID());
        budgets.add(foodBudget);

        friendships.add(new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED));
        friendships.add(new Friendship(USER_C, USER_A, FriendshipStatus.ACCEPTED));

        Clock fixedClock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        ExpensesProperties expensesProperties = new ExpensesProperties();
        BudgetsProperties budgetsProperties = new BudgetsProperties();

        ExpenseRepository expenseRepo = expenseRepoProxy();
        ExpenseParticipantRepository participantRepo = participantRepoProxy();
        BudgetRepository budgetRepo = budgetRepoProxy();
        UserRepository userRepo = userRepoProxy();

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
    @DisplayName("POST /v1/expenses creates personal expense, derives source, and enforces idempotency")
    void createPersonalExpense_AndIdempotency() throws Exception {
        String body = """
                {
                  "name": "  Morning Coffee  ",
                  "amountMinor": 15000,
                  "paymentMode": "CASH",
                  "categoryId": "food",
                  "expenseDate": "2026-11-20"
                }
                """;

        MvcResult first = mockMvc.perform(post("/v1/expenses")
                        .header("Idempotency-Key", "idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Morning Coffee"))
                .andExpect(jsonPath("$.derivedSource").value("CASH"))
                .andExpect(jsonPath("$.userShareMinor").value(15000))
                .andExpect(jsonPath("$.isSplit").value(false))
                .andReturn();

        JsonNode firstJson = objectMapper.readTree(first.getResponse().getContentAsString());
        String firstId = firstJson.get("id").asText();

        // Replay with same Idempotency-Key -> returns same expense without creating duplicate
        mockMvc.perform(post("/v1/expenses")
                        .header("Idempotency-Key", "idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(firstId));

        assertThat(expenses).hasSize(1);
        assertThat(auditLogs).anyMatch(l -> "EXPENSE_CREATED".equals(l.getAction()));

        // Same key with different payload -> 409 IDEMPOTENCY_CONFLICT
        mockMvc.perform(post("/v1/expenses")
                        .header("Idempotency-Key", "idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Different Coffee",
                                  "amountMinor": 15000,
                                  "paymentMode": "CASH",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-20"
                                }
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("IDEMPOTENCY_CONFLICT"));
    }

    @Test
    @DisplayName("POST /v1/expenses distributes equal split remainders and emits outbox event")
    void createEqualSplitExpense_DistributesRemainderDeterministically() throws Exception {
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Team Lunch",
                                  "amountMinor": 10000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-19",
                                  "split": {
                                    "splitType": "EQUAL",
                                    "participants": [
                                      { "userId": "%s" },
                                      { "userId": "%s" },
                                      { "userId": "%s" }
                                    ]
                                  }
                                }
                                """.formatted(USER_A, USER_B, USER_C)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.isSplit").value(true))
                .andExpect(jsonPath("$.userShareMinor").value(3334))
                .andExpect(jsonPath("$.participants[0].shareMinor").value(3334))
                .andExpect(jsonPath("$.participants[1].shareMinor").value(3333))
                .andExpect(jsonPath("$.participants[2].shareMinor").value(3333));

        assertThat(outboxEvents).anyMatch(e -> "SPLIT_EXPENSE_CREATED".equals(e.getEventType()));
        assertThat(auditLogs).anyMatch(l -> "SPLIT_EXPENSE_CREATED".equals(l.getAction()));
    }

    @Test
    @DisplayName("POST /v1/expenses rejects future date, invalid category, mismatched exact split, and unknown participants")
    void createExpense_RejectsInvalidInputs() throws Exception {
        // Future date
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Future Dinner",
                                  "amountMinor": 1000,
                                  "paymentMode": "CASH",
                                  "categoryId": "others",
                                  "expenseDate": "2026-11-25"
                                }
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("FUTURE_DATE_NOT_ALLOWED"));

        // Invalid category
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Unknown Cat",
                                  "amountMinor": 1000,
                                  "paymentMode": "CASH",
                                  "categoryId": "nonexistent",
                                  "expenseDate": "2026-11-20"
                                }
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CATEGORY"));

        // Exact split mismatch
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Bad Split",
                                  "amountMinor": 10000,
                                  "paymentMode": "CREDIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-20",
                                  "split": {
                                    "splitType": "EXACT_AMOUNT",
                                    "participants": [
                                      { "userId": "%s", "shareMinor": 5000 },
                                      { "userId": "%s", "shareMinor": 4000 }
                                    ]
                                  }
                                }
                                """.formatted(USER_A, USER_B)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("SPLIT_TOTAL_MISMATCH"));

        // Non-friend participant
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Stranger Split",
                                  "amountMinor": 10000,
                                  "paymentMode": "CREDIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-11-20",
                                  "split": {
                                    "splitType": "EQUAL",
                                    "participants": [
                                      { "userId": "%s" },
                                      { "userId": "%s" }
                                    ]
                                  }
                                }
                                """.formatted(USER_A, STRANGER)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_PARTICIPANT"));
    }

    private void seedUser(UUID id, String name) {
        User u = new User(null, name.toLowerCase() + "@example.com", name);
        u.setId(id);
        users.put(id, u);
    }

    @Test
    @DisplayName("POST /v1/expenses on a previous month opens recurring budget with same amount and rejects non-recurring")
    void createExpensePreviousMonth_AutoOpensRecurringBudget() throws Exception {
        UUID recurringId = UUID.randomUUID();
        Budget recurringShopping = new Budget(USER_A, "Shopping", "shopping", "shopping", 420_000L, "INR",
                BudgetSource.INCOME, 11, 2026, true, null);
        recurringShopping.setId(recurringId);
        budgets.add(recurringShopping);

        // Non-recurring Food budget in Nov must NOT auto-open in Oct
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Past Meal",
                                  "amountMinor": 12000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "food",
                                  "expenseDate": "2026-10-15"
                                }
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_CATEGORY"));

        // Recurring Shopping in Nov auto-opens Shopping in Oct with same 420_000L amount
        mockMvc.perform(post("/v1/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Past Shoes",
                                  "amountMinor": 50000,
                                  "paymentMode": "DEBIT_CARD",
                                  "categoryId": "shopping",
                                  "expenseDate": "2026-10-15"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.categoryId").value("shopping"))
                .andExpect(jsonPath("$.categoryName").value("Shopping"));

        Budget openedOct = budgets.stream()
                .filter(b -> b.getYear() == 2026 && b.getMonth() == 10 && "shopping".equals(b.getCategoryId()))
                .findFirst()
                .orElse(null);
        assertThat(openedOct).isNotNull();
        assertThat(openedOct.getAmountMinor()).isEqualTo(420_000L);
        assertThat(openedOct.isCarryForward()).isTrue();
        assertThat(openedOct.getOriginalBudgetId()).isEqualTo(recurringId);
        assertThat(openedOct.getSource()).isEqualTo(BudgetSource.INCOME);
    }

    @Test
    @DisplayName("POST /v1/expenses honors X-Timezone when client calendar day is ahead of UTC")
    void createExpense_HonorsClientTimezoneHeader() throws Exception {
        // 2026-11-20T19:00:00Z is Nov 20 in UTC, but already Nov 21 00:30 in Asia/Kolkata.
        Clock lateUtcClock = Clock.fixed(Instant.parse("2026-11-20T19:00:00Z"), ZoneOffset.UTC);
        ExpensesProperties expensesProperties = new ExpensesProperties();
        BudgetsProperties budgetsProperties = new BudgetsProperties();
        ExpenseReadService readService = new ExpenseReadService(
                expenseRepoProxy(), participantRepoProxy(), budgetRepoProxy(), userRepoProxy(),
                expensesProperties, budgetsProperties, lateUtcClock);
        ExpenseCommandService commandService = new ExpenseCommandService(
                expenseRepoProxy(), participantRepoProxy(), idempotencyRepoProxy(), auditRepoProxy(),
                outboxRepoProxy(), budgetRepoProxy(), friendshipRepoProxy(), readService,
                expensesProperties, new FriendsRateLimiter(), lateUtcClock);

        MockMvc tzMvc = MockMvcBuilders.standaloneSetup(new ExpenseController(readService, commandService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class);
                    }

                    @Override
                    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                                  NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                        return new UserPrincipal(USER_A, "alice@example.com");
                    }
                })
                .build();

        String payload = """
                {
                  "name": "Midnight Tea",
                  "amountMinor": 1500,
                  "paymentMode": "CASH",
                  "categoryId": "others",
                  "expenseDate": "2026-11-21"
                }
                """;

        tzMvc.perform(post("/v1/expenses")
                        .header("X-Timezone", "UTC")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("FUTURE_DATE_NOT_ALLOWED"));

        tzMvc.perform(post("/v1/expenses")
                        .header("X-Timezone", "Asia/Kolkata")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payload))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.expenseDate").value("2026-11-21"));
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
                    case "findByIdAndDeletedAtIsNull" -> Optional.ofNullable(expenses.get(args[0]))
                            .filter(e -> !e.isDeleted());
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
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseParticipantRepository method: " + method.getName());
                });
    }

    private ExpenseIdempotencyKeyRepository idempotencyRepoProxy() {
        return (ExpenseIdempotencyKeyRepository) Proxy.newProxyInstance(
                ExpenseIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseIdempotencyKeyRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByUserIdAndIdempotencyKey" -> {
                        UUID uid = (UUID) args[0];
                        String key = (String) args[1];
                        yield idempotencyKeys.stream()
                                .filter(k -> k.getUserId().equals(uid) && k.getIdempotencyKey().equals(key))
                                .findFirst();
                    }
                    case "save" -> {
                        ExpenseIdempotencyKey k = (ExpenseIdempotencyKey) args[0];
                        idempotencyKeys.add(k);
                        yield k;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseIdempotencyKeyRepository method: " + method.getName());
                });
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
                    if ("findByUserIdAndCarryForwardTrueOrderByYearDescMonthDescCreatedAtAscIdAsc".equals(method.getName())) {
                        UUID uid = (UUID) args[0];
                        return budgets.stream()
                                .filter(b -> b.getUserId().equals(uid) && b.isCarryForward())
                                .sorted(Comparator.comparingInt(Budget::getYear).reversed()
                                        .thenComparing(Comparator.comparingInt(Budget::getMonth).reversed()))
                                .toList();
                    }
                    if ("saveAndFlush".equals(method.getName()) || "save".equals(method.getName())) {
                        Budget budget = (Budget) args[0];
                        if (budget.getId() == null) {
                            budget.setId(UUID.randomUUID());
                        }
                        budgets.removeIf(b -> b.getId().equals(budget.getId()));
                        budgets.add(budget);
                        return budget;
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
