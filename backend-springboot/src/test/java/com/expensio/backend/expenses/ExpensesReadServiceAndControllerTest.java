package com.expensio.backend.expenses;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.controller.ExpenseController;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.ExpenseParticipant;
import com.expensio.backend.expenses.domain.ParticipantRole;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.domain.SettlementStatus;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.expenses.service.ExpenseReadService;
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
import org.springframework.data.domain.Pageable;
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
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExpensesReadServiceAndControllerTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID USER_C = UUID.fromString("cccccccc-cccc-cccc-cccc-cccccccccccc");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Expense> expenses = new ConcurrentHashMap<>();
    private final List<ExpenseParticipant> participants = new ArrayList<>();
    private final List<Budget> budgets = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
    private final ObjectMapper objectMapper = new ObjectMapper();

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        expenses.clear();
        participants.clear();
        budgets.clear();
        activeCaller.set(USER_A);

        User userA = new User(null, "a@example.com", "Alice");
        userA.setId(USER_A);
        users.put(USER_A, userA);

        User userB = new User(null, "b@example.com", "Bob");
        userB.setId(USER_B);
        users.put(USER_B, userB);

        User userC = new User(null, "c@example.com", "Charlie");
        userC.setId(USER_C);
        users.put(USER_C, userC);

        Budget foodBudget = new Budget(USER_A, "Food", "food", "food", 500_000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        foodBudget.setId(UUID.randomUUID());
        budgets.add(foodBudget);

        Clock fixedClock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        ExpenseReadService readService = new ExpenseReadService(
                expenseRepoProxy(),
                participantRepoProxy(),
                budgetRepoProxy(),
                userRepoProxy(),
                new ExpensesProperties(),
                new BudgetsProperties(),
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

        mockMvc = MockMvcBuilders.standaloneSetup(new ExpenseController(readService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("GET /v1/expenses paginates with cursor and GET /v1/expenses/summary sums own shares only")
    void listAndSummary_RespectCursorAndOwnShares() throws Exception {
        // 1. Personal expense by Alice: 10000
        seedExpense(USER_A, "Coffee", 10_000L, PaymentMode.CASH, "food", LocalDate.of(2026, 11, 10), false,
                Instant.parse("2026-11-10T09:00:00Z"));
        // 2. Split expense created by Alice (total 30000, Alice share 15000, Bob share 15000)
        Expense splitByAlice = seedExpense(USER_A, "Dinner", 30_000L, PaymentMode.DEBIT_CARD, "food",
                LocalDate.of(2026, 11, 15), true, Instant.parse("2026-11-15T19:00:00Z"));
        participants.add(new ExpenseParticipant(splitByAlice.getId(), USER_A, 15_000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));
        participants.add(new ExpenseParticipant(splitByAlice.getId(), USER_B, 15_000L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED));

        // 3. Split expense created by Bob where Alice is a participant (total 40000, Bob 25000, Alice 15000)
        Expense splitByBob = seedExpense(USER_B, "Cab", 40_000L, PaymentMode.CREDIT_CARD, "travel",
                LocalDate.of(2026, 11, 18), true, Instant.parse("2026-11-18T12:00:00Z"));
        participants.add(new ExpenseParticipant(splitByBob.getId(), USER_B, 25_000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));
        participants.add(new ExpenseParticipant(splitByBob.getId(), USER_A, 15_000L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED));

        // Summary should be 10000 + 15000 + 15000 = 40000
        mockMvc.perform(get("/v1/expenses/summary").param("month", "2026-11"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.month").value("2026-11"))
                .andExpect(jsonPath("$.totalMinor").value(40_000))
                .andExpect(jsonPath("$.expenseCount").value(3));

        // Page 1 (limit 2): Cab (Nov 18, canEdit=false), Dinner (Nov 15, canEdit=true)
        MvcResult page1Result = mockMvc.perform(get("/v1/expenses")
                        .param("month", "2026-11")
                        .param("limit", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(2))
                .andExpect(jsonPath("$.items[0].name").value("Cab"))
                .andExpect(jsonPath("$.items[0].canEdit").value(false))
                .andExpect(jsonPath("$.items[0].userShareMinor").value(15_000))
                .andExpect(jsonPath("$.items[0].categoryId").value("others"))
                .andExpect(jsonPath("$.items[1].name").value("Dinner"))
                .andExpect(jsonPath("$.items[1].canEdit").value(true))
                .andExpect(jsonPath("$.items[1].iconId").value("food"))
                .andExpect(jsonPath("$.hasMore").value(true))
                .andReturn();

        JsonNode page1Json = objectMapper.readTree(page1Result.getResponse().getContentAsString());
        String nextCursor = page1Json.get("nextCursor").asText();
        assertThat(nextCursor).isNotBlank();

        // Page 2 (cursor): Coffee (Nov 10), hasMore=false
        mockMvc.perform(get("/v1/expenses")
                        .param("month", "2026-11")
                        .param("limit", "2")
                        .param("cursor", nextCursor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items.length()").value(1))
                .andExpect(jsonPath("$.items[0].name").value("Coffee"))
                .andExpect(jsonPath("$.hasMore").value(false));
    }

    @Test
    @DisplayName("A budget icon change does not change the expense icon")
    void expenseIconStaysWhenBudgetIconChanges() throws Exception {
        seedExpense(USER_A, "Dinner", 30_000L, PaymentMode.DEBIT_CARD, "food",
                LocalDate.of(2026, 11, 15), false, Instant.parse("2026-11-15T19:00:00Z"));

        budgets.get(0).setIconId("cafe");
        budgets.get(0).setCategoryId("cafe");

        mockMvc.perform(get("/v1/expenses").param("month", "2026-11"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.items[0].categoryId").value("food"))
                .andExpect(jsonPath("$.items[0].iconId").value("food"));
    }

    @Test
    @DisplayName("GET /v1/expenses/{id}, /categories and /config enforce access and return metadata")
    void detailCategoriesAndConfig_WorkAsSpecified() throws Exception {
        Expense splitByBob = seedExpense(USER_B, "Cab", 40_000L, PaymentMode.CREDIT_CARD, "travel",
                LocalDate.of(2026, 11, 18), true, Instant.parse("2026-11-18T12:00:00Z"));
        participants.add(new ExpenseParticipant(splitByBob.getId(), USER_B, 25_000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));
        participants.add(new ExpenseParticipant(splitByBob.getId(), USER_A, 15_000L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED));

        // Alice (participant) can read
        mockMvc.perform(get("/v1/expenses/" + splitByBob.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.canEdit").value(false))
                .andExpect(jsonPath("$.userShareMinor").value(15_000));

        // Charlie (unrelated) gets 403 EXPENSE_ACCESS_DENIED
        activeCaller.set(USER_C);
        mockMvc.perform(get("/v1/expenses/" + splitByBob.getId()))
                .andExpect(status().isForbidden())
                .andExpect(jsonPath("$.code").value("EXPENSE_ACCESS_DENIED"));

        // Alice categories: Food + system others
        activeCaller.set(USER_A);
        mockMvc.perform(get("/v1/expenses/categories").param("month", "2026-11"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories.length()").value(2))
                .andExpect(jsonPath("$.categories[0].categoryId").value("food"))
                .andExpect(jsonPath("$.categories[1].categoryId").value("others"))
                .andExpect(jsonPath("$.categories[1].systemManaged").value(true));

        // Config
        mockMvc.perform(get("/v1/expenses/config"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.paymentModeToSource.CASH").value("CASH"))
                .andExpect(jsonPath("$.paymentModeToSource.DEBIT_CARD").value("INCOME"))
                .andExpect(jsonPath("$.paymentModeToSource.CREDIT_CARD").value("INCOME"))
                .andExpect(jsonPath("$.splitTypes.length()").value(2));
    }

    @Test
    @DisplayName("GET /v1/expenses/categories for a previous month returns only recurring (carryForward) categories")
    void categoriesForPreviousMonth_ReturnsRecurringOnly() throws Exception {
        Budget recurringTravel = new Budget(USER_A, "Travel", "travel", "travel", 250_000L, "INR",
                BudgetSource.INCOME, 11, 2026, true, null);
        recurringTravel.setId(UUID.randomUUID());
        budgets.add(recurringTravel);

        // Month 2026-10 is before fixedClock (2026-11). Only recurring Travel should appear (not Food or Others).
        mockMvc.perform(get("/v1/expenses/categories").param("month", "2026-10"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.categories.length()").value(1))
                .andExpect(jsonPath("$.categories[0].categoryId").value("travel"))
                .andExpect(jsonPath("$.categories[0].name").value("Travel"));
    }

    private Expense seedExpense(
            UUID creatorUserId,
            String name,
            long amountMinor,
            PaymentMode mode,
            String categoryId,
            LocalDate date,
            boolean split,
            Instant createdAt) {
        Expense e = new Expense(creatorUserId, name, amountMinor, "INR", mode, categoryId, date, split);
        e.setId(UUID.randomUUID());
        e.setCreatedAt(createdAt);
        e.setUpdatedAt(createdAt);
        expenses.put(e.getId(), e);
        return e;
    }

    private ExpenseRepository expenseRepoProxy() {
        Comparator<Expense> orderDesc = Comparator
                .comparing(Expense::getExpenseDate, Comparator.reverseOrder())
                .thenComparing(Expense::getCreatedAt, Comparator.reverseOrder())
                .thenComparing(Expense::getId, Comparator.reverseOrder());

        return (ExpenseRepository) Proxy.newProxyInstance(
                ExpenseRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByIdAndDeletedAtIsNull" -> Optional.ofNullable(expenses.get(args[0]))
                            .filter(e -> !e.isDeleted());
                    case "findAllVisibleForMonth" -> {
                        UUID uid = (UUID) args[0];
                        LocalDate start = (LocalDate) args[1];
                        LocalDate end = (LocalDate) args[2];
                        yield expenses.values().stream()
                                .filter(e -> !e.isDeleted() && !e.getExpenseDate().isBefore(start) && !e.getExpenseDate().isAfter(end))
                                .filter(e -> isVisibleTo(e, uid))
                                .sorted(orderDesc)
                                .toList();
                    }
                    case "findVisibleForMonthFirstPage" -> {
                        UUID uid = (UUID) args[0];
                        LocalDate start = (LocalDate) args[1];
                        LocalDate end = (LocalDate) args[2];
                        Pageable pageable = (Pageable) args[3];
                        yield expenses.values().stream()
                                .filter(e -> !e.isDeleted() && !e.getExpenseDate().isBefore(start) && !e.getExpenseDate().isAfter(end))
                                .filter(e -> isVisibleTo(e, uid))
                                .sorted(orderDesc)
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    case "findVisibleForMonthAfterCursor" -> {
                        UUID uid = (UUID) args[0];
                        LocalDate start = (LocalDate) args[1];
                        LocalDate end = (LocalDate) args[2];
                        LocalDate cDate = (LocalDate) args[3];
                        Instant cCreatedAt = (Instant) args[4];
                        UUID cId = (UUID) args[5];
                        Pageable pageable = (Pageable) args[6];
                        yield expenses.values().stream()
                                .filter(e -> !e.isDeleted() && !e.getExpenseDate().isBefore(start) && !e.getExpenseDate().isAfter(end))
                                .filter(e -> isVisibleTo(e, uid))
                                .filter(e -> e.getExpenseDate().isBefore(cDate)
                                        || (e.getExpenseDate().equals(cDate) && e.getCreatedAt().isBefore(cCreatedAt))
                                        || (e.getExpenseDate().equals(cDate) && e.getCreatedAt().equals(cCreatedAt)
                                        && e.getId().compareTo(cId) < 0))
                                .sorted(orderDesc)
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseRepository method: " + method.getName());
                });
    }

    private boolean isVisibleTo(Expense e, UUID uid) {
        if (e.getCreatorUserId().equals(uid)) {
            return true;
        }
        return participants.stream().anyMatch(p -> p.getExpenseId().equals(e.getId()) && p.getUserId().equals(uid));
    }

    private ExpenseParticipantRepository participantRepoProxy() {
        return (ExpenseParticipantRepository) Proxy.newProxyInstance(
                ExpenseParticipantRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseParticipantRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByExpenseId" -> {
                        UUID expenseId = (UUID) args[0];
                        yield participants.stream().filter(p -> p.getExpenseId().equals(expenseId)).toList();
                    }
                    case "findByExpenseIdIn" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        yield participants.stream().filter(p -> ids.contains(p.getExpenseId())).toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseParticipantRepository method: " + method.getName());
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
                    throw new UnsupportedOperationException("Unimplemented BudgetRepository method: " + method.getName());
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
