package com.expensio.backend.budgets;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAlertState;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.domain.PaceStatus;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.repository.BudgetAlertStateRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.budgets.service.BudgetAlertScheduler;
import com.expensio.backend.budgets.service.BudgetAlertService;
import com.expensio.backend.config.AppConfig;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.exception.ResourceNotFoundException;
import com.expensio.backend.notifications.controller.NotificationController;
import com.expensio.backend.notifications.domain.UserNotification;
import com.expensio.backend.notifications.repository.NotificationRepository;
import com.expensio.backend.notifications.service.NotificationService;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.data.domain.Pageable;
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
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicLong;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BudgetPaceAndAlertTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    @Test
    @DisplayName("pace math covers last day, zero days left, zero budget and overspend")
    void paceMath() {
        YearMonth november = YearMonth.of(2026, 11);
        BudgetPace.Result lastDay = BudgetPace.compute(10_000L, 7_000L, november, LocalDate.of(2026, 11, 30));
        assertEquals(1, lastDay.daysLeft());
        assertEquals(3_000L, lastDay.safeToSpendMinorPerDay());
        assertEquals(7_000L, lastDay.projectedSpendMinor());
        assertEquals(PaceStatus.ON_TRACK, lastDay.paceStatus());

        BudgetPace.Result closed = BudgetPace.compute(10_000L, 4_000L, november, LocalDate.of(2026, 12, 1));
        assertEquals(0, closed.daysLeft());
        assertEquals(0L, closed.safeToSpendMinorPerDay());
        assertEquals(4_000L, closed.projectedSpendMinor());

        BudgetPace.Result over = BudgetPace.compute(10_000L, 15_000L, november, LocalDate.of(2026, 11, 10));
        assertEquals(0L, over.safeToSpendMinorPerDay());
        assertEquals(PaceStatus.EXCEEDED, over.paceStatus());
        assertTrue(over.remainingMinor() < 0);
        assertEquals(45_000L, over.projectedSpendMinor());

        BudgetPace.Result zero = BudgetPace.compute(0L, 0L, november, LocalDate.of(2026, 11, 10));
        assertEquals(PaceStatus.ON_TRACK, zero.paceStatus());
        assertEquals(0.0, zero.percentUsed());
        assertEquals(PaceStatus.EXCEEDED, BudgetPace.paceStatus(0L, 50L));

        BudgetPace.Result early = BudgetPace.compute(30_000L, 10_000L, november, LocalDate.of(2026, 11, 10));
        assertEquals(21, early.daysLeft());
        assertEquals(952L, early.safeToSpendMinorPerDay());
        assertEquals(30_000L, early.projectedSpendMinor());
        assertEquals(PaceStatus.ON_TRACK, early.paceStatus());
        assertEquals(PaceStatus.WARNING, BudgetPace.paceStatus(1_000L, 800L));
        assertEquals(PaceStatus.EXCEEDED, BudgetPace.paceStatus(1_000L, 1_000L));
        assertEquals(PaceStatus.ON_TRACK, BudgetPace.paceStatus(1_000L, 799L));
        assertTrue(BudgetPace.thresholdCrossed(1_000L, 500L, 50));
        assertTrue(!BudgetPace.thresholdCrossed(1_000L, 499L, 50));

        BudgetPace.Result dayOne = BudgetPace.compute(3_000L, 100L, november, LocalDate.of(2026, 11, 1));
        assertEquals(30, dayOne.daysLeft());
        assertEquals(3_000L, dayOne.projectedSpendMinor());

        Clock beforeMidnight = Clock.fixed(Instant.parse("2026-11-30T18:00:00Z"), ZoneOffset.UTC);
        Clock afterMidnight = Clock.fixed(Instant.parse("2026-11-30T19:00:00Z"), ZoneOffset.UTC);
        java.util.TimeZone previous = java.util.TimeZone.getDefault();
        java.util.TimeZone.setDefault(java.util.TimeZone.getTimeZone("UTC"));
        try {
            assertEquals(LocalDate.of(2026, 11, 30), BudgetPace.today(beforeMidnight));
            assertEquals(LocalDate.of(2026, 12, 1), BudgetPace.today(afterMidnight));
            assertEquals(LocalDate.of(2026, 12, 1), BudgetPace.today(afterMidnight));
        } finally {
            java.util.TimeZone.setDefault(previous);
        }
    }

    @Test
    @DisplayName("rows with the same created_at are not skipped or repeated across pages")
    void cursorDoesNotSkipEqualTimestamps() throws Exception {
        List<UserNotification> rows = new ArrayList<>();
        Instant same = Instant.parse("2026-12-01T00:00:00Z");
        for (int i = 0; i < 3; i++) {
            UserNotification row = new UserNotification(USER_A, "BUDGET_THRESHOLD", "Same " + i, "body", "{}", same);
            row.setId(UUID.randomUUID());
            rows.add(row);
        }
        rows.sort(Comparator.comparing(UserNotification::getId));
        NotificationController controller = new NotificationController(new NotificationService(notificationRepository(rows), Clock.systemUTC()));
        AtomicLong actor = new AtomicLong(0);
        MockMvc mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver(actor))
                .build();
        String first = mockMvc.perform(get("/api/v1/notifications").param("limit", "2"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andReturn().getResponse().getContentAsString();
        String cursor = first.replaceAll(".*\"nextCursor\":\"([^\"]+)\".*", "$1");
        String second = mockMvc.perform(get("/api/v1/notifications").param("limit", "2").param("cursor", cursor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andReturn().getResponse().getContentAsString();
        assertTrue(!first.contains(second.substring(second.indexOf("Same"))));
    }

    @Test
    @DisplayName("each threshold fires once, re-arms after spend drops, and a new month starts clean")
    void alertsFireOnceRearmAndReset() {
        Harness harness = new Harness();
        Budget november = harness.addBudget(USER_A, "Food", 10_000L, 11, 2026);
        Budget december = harness.addBudget(USER_A, "Food", 10_000L, 12, 2026);
        harness.spent.put(key(11, november.getId()), 8_000L);

        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(2, harness.statesFor(november.getId()).size());
        assertEquals(1, harness.notifications.size());

        harness.spent.put(key(11, november.getId()), 1_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(0, harness.statesFor(november.getId()).size());

        harness.spent.put(key(11, november.getId()), 8_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(2, harness.statesFor(november.getId()).size());
        assertEquals(2, harness.notifications.size());

        harness.spent.put(key(12, december.getId()), 1_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 12);
        assertEquals(0, harness.statesFor(december.getId()).size());
        assertEquals(2, harness.statesFor(november.getId()).size());
    }

    @Test
    @DisplayName("only the caller's share counts, and moving an expense evaluates both months")
    void shareAndMonthMove() {
        Harness harness = new Harness();
        Budget food = harness.addBudget(USER_A, "Food", 10_000L, 11, 2026);
        harness.spent.put(key(11, food.getId()), 4_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(0, harness.notifications.size());

        harness.spent.put(key(11, food.getId()), 8_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(2, harness.statesFor(food.getId()).size());

        Budget december = harness.addBudget(USER_A, "Food", 10_000L, 12, 2026);
        harness.spent.put(key(11, food.getId()), 0L);
        harness.spent.put(key(12, december.getId()), 10_000L);
        harness.service.onExpenseTouched(USER_A, LocalDate.of(2026, 11, 20), LocalDate.of(2026, 12, 4));
        assertEquals(0, harness.statesFor(food.getId()).size());
        assertEquals(3, harness.statesFor(december.getId()).size());
    }

    @Test
    @DisplayName("crossing 50, 80 and 100 together records all three, and a duplicate insert does not notify again")
    void jumpAndDuplicateInsert() {
        Harness harness = new Harness();
        Budget food = harness.addBudget(USER_A, "Food", 10_000L, 11, 2026);
        harness.spent.put(key(11, food.getId()), 10_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(3, harness.statesFor(food.getId()).size());
        assertEquals(1, harness.notifications.size());
        assertTrue(harness.notifications.get(0).getTitle().contains("100"));

        harness.forceDuplicate = true;
        harness.states.clear();
        harness.service.evaluateUserMonth(USER_A, 2026, 11);
        assertEquals(1, harness.notifications.size());
        assertEquals(0, harness.statesFor(food.getId()).size());
    }

    @Test
    @DisplayName("raising the budget amount clears thresholds that are no longer crossed, and the baseline sends no alerts")
    void amountChangeRearmsAndBaselineIsSilent() throws Exception {
        Harness harness = new Harness();
        Budget food = harness.addBudget(USER_A, "Food", 10_000L, 12, 2026);
        harness.spent.put(key(12, food.getId()), 8_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 12, false);
        assertEquals(2, harness.statesFor(food.getId()).size());
        assertEquals(0, harness.notifications.size());

        food.setAmountMinor(20_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 12);
        assertEquals(0, harness.statesFor(food.getId()).size());
        assertEquals(0, harness.notifications.size());

        food.setAmountMinor(10_000L);
        harness.service.evaluateUserMonth(USER_A, 2026, 12);
        assertEquals(2, harness.statesFor(food.getId()).size());
        assertEquals(1, harness.notifications.size());
        assertTrue(harness.notifications.get(0).getTitle().contains("80"));
        var alertData = new AppConfig().objectMapper().readTree(harness.notifications.get(0).getData());
        assertEquals(food.getId().toString(), alertData.get("budgetId").asText());
        assertEquals(80, alertData.get("threshold").asInt());
        assertEquals(12, alertData.get("month").asInt());
        assertEquals(2026, alertData.get("year").asInt());

        harness.failMonthList = true;
        harness.claimedBaseline = false;
        harness.service.seedOpenMonthWithoutNotifying();
        assertEquals(false, harness.claimedBaseline);
        harness.failMonthList = false;

        harness.service.seedOpenMonthWithoutNotifying();
        assertEquals(1, harness.notifications.size());
        harness.service.seedOpenMonthWithoutNotifying();
        assertEquals(1, harness.notifications.size());
    }

    @Test
    @DisplayName("delete and restore cross a threshold once per crossing, and a future month sends nothing")
    void rearmCycleAndFutureMonth() {
        Harness harness = new Harness();
        Budget food = harness.addBudget(USER_A, "Food", 10_000L, 12, 2026);
        for (int crossing = 1; crossing <= 2; crossing++) {
            harness.spent.put(key(12, food.getId()), 11_000L);
            harness.service.evaluateUserMonth(USER_A, 2026, 12);
            assertEquals(crossing, harness.notifications.size());
            assertEquals(3, harness.statesFor(food.getId()).size());
            harness.service.evaluateUserMonth(USER_A, 2026, 12);
            assertEquals(crossing, harness.notifications.size());
            harness.spent.put(key(12, food.getId()), 0L);
            harness.service.evaluateUserMonth(USER_A, 2026, 12);
            assertEquals(0, harness.statesFor(food.getId()).size());
            assertEquals(crossing, harness.notifications.size());
        }

        Budget later = harness.addBudget(USER_A, "Later", 10_000L, 1, 2027);
        harness.spent.put(key(1, later.getId()), 11_000L);
        harness.service.evaluateUserMonth(USER_A, 2027, 1);
        assertEquals(0, harness.statesFor(later.getId()).size());
        assertEquals(2, harness.notifications.size());

        BudgetPace.Result past = BudgetPace.compute(10_000L, 4_000L, YearMonth.of(2026, 10), LocalDate.of(2026, 12, 6));
        assertEquals(0, past.daysLeft());
        assertEquals(0L, past.safeToSpendMinorPerDay());
        assertEquals(4_000L, past.projectedSpendMinor());
        BudgetPace.Result future = BudgetPace.compute(10_000L, 0L, YearMonth.of(2027, 1), LocalDate.of(2026, 12, 6));
        assertEquals(31, future.daysLeft());
        assertEquals(0L, future.projectedSpendMinor());
    }

    @Test
    @DisplayName("one hundred budgets are checked with one state read and one insert")
    void hundredBudgetsDoNotQueryPerBudget() {
        Harness harness = new Harness();
        for (int i = 0; i < 100; i++) {
            Budget budget = harness.addBudget(USER_A, "B" + i, 1_000L, 12, 2026);
            harness.spent.put(key(12, budget.getId()), 1_000L);
        }
        harness.service.evaluateUserMonth(USER_A, 2026, 12);
        assertEquals(1, harness.calls.get("findByBudgetIdInAndPeriodStart"));
        assertEquals(1, harness.calls.get("insertAllIfAbsent"));
        assertEquals(100, harness.notifications.size());
    }

    @Test
    @DisplayName("scheduled check evaluates each user once for the open Kolkata month")
    void schedulerEvaluatesCurrentMonth() {
        Harness harness = new Harness();
        harness.addBudget(USER_A, "Food", 10_000L, 12, 2026);
        harness.addBudget(USER_A, "Travel", 10_000L, 12, 2026);
        harness.addBudget(USER_B, "Rent", 10_000L, 12, 2026);
        Clock clock = Clock.fixed(Instant.parse("2026-12-06T06:00:00Z"), ZoneOffset.UTC);
        BudgetAlertScheduler scheduler = new BudgetAlertScheduler(harness.budgetRepository(), harness.service, clock);
        scheduler.evaluateOpenMonth();
        assertTrue(harness.evaluatedUsers.contains(USER_A));
        assertTrue(harness.evaluatedUsers.contains(USER_B));
        assertEquals(2, harness.evaluatedUsers.stream().distinct().count());
    }

    @Test
    @DisplayName("user A cannot read or mark user B's notifications, and the list is paginated")
    void notificationAuthorizationAndPagination() throws Exception {
        List<UserNotification> rows = new ArrayList<>();
        Instant start = Instant.parse("2026-12-01T00:00:00Z");
        for (int i = 0; i < 3; i++) {
            UserNotification row = new UserNotification(USER_A, "BUDGET_THRESHOLD", "A " + i, "body", "{}", start.plusSeconds(i));
            row.setId(UUID.randomUUID());
            rows.add(row);
        }
        UserNotification other = new UserNotification(USER_B, "BUDGET_THRESHOLD", "B", "secret", "{}", start.plusSeconds(9));
        other.setId(UUID.randomUUID());
        rows.add(other);

        NotificationRepository repository = notificationRepository(rows);
        NotificationService service = new NotificationService(repository, Clock.systemUTC());
        AtomicLong actor = new AtomicLong(0);
        MockMvc mockMvc = MockMvcBuilders
                .standaloneSetup(new NotificationController(service))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver(actor))
                .addFilters(new RequestIdFilter())
                .build();

        actor.set(0);
        String firstPage = mockMvc.perform(get("/api/v1/notifications").param("limit", "2").accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(2))
                .andExpect(jsonPath("$.data.hasMore").value(true))
                .andExpect(jsonPath("$.data.unreadCount").value(3))
                .andReturn().getResponse().getContentAsString();
        String cursor = firstPage.replaceAll(".*\"nextCursor\":\"([^\"]+)\".*", "$1");

        mockMvc.perform(get("/api/v1/notifications").param("limit", "2").param("cursor", cursor))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.items.length()").value(1))
                .andExpect(jsonPath("$.data.hasMore").value(false))
                .andExpect(jsonPath("$.data.items[0].title").value("A 0"));

        actor.set(1);
        mockMvc.perform(post("/api/v1/notifications/" + rows.get(0).getId() + "/read"))
                .andExpect(status().isNotFound());

    }

    @Test
    @DisplayName("mark read of another user's notification is rejected by the service")
    void serviceRejectsCrossUserRead() {
        List<UserNotification> rows = new ArrayList<>();
        UserNotification other = new UserNotification(USER_B, "BUDGET_THRESHOLD", "B", "secret", "{}", Instant.parse("2026-12-01T00:00:00Z"));
        other.setId(UUID.randomUUID());
        rows.add(other);
        NotificationService service = new NotificationService(notificationRepository(rows), Clock.systemUTC());
        assertThrows(ResourceNotFoundException.class, () -> service.markRead(USER_A, other.getId()));
        assertEquals(0, service.list(USER_A, null, 20).items().size());
        assertEquals(1, service.list(USER_B, null, 20).items().size());
    }

    private static HandlerMethodArgumentResolver principalResolver(AtomicLong actor) {
        return new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class);
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                          NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                return new UserPrincipal(actor.get() == 0 ? USER_A : USER_B);
            }
        };
    }

    private static String key(int month, UUID budgetId) {
        return month + ":" + budgetId;
    }

    private static NotificationRepository notificationRepository(List<UserNotification> rows) {
        return (NotificationRepository) Proxy.newProxyInstance(
                NotificationRepository.class.getClassLoader(),
                new Class<?>[]{NotificationRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findFirstPage" -> page(rows, (UUID) args[0], null, null, (Pageable) args[1]);
                    case "findAfterCursor" -> page(rows, (UUID) args[0], (Instant) args[1], (UUID) args[2], (Pageable) args[3]);
                    case "countByUserIdAndReadAtIsNull" -> rows.stream()
                            .filter(row -> row.getUserId().equals(args[0]) && row.getReadAt() == null)
                            .count();
                    case "findByIdAndUserId" -> rows.stream()
                            .filter(row -> row.getId().equals(args[0]) && row.getUserId().equals(args[1]))
                            .findFirst();
                    case "save" -> {
                        UserNotification row = (UserNotification) args[0];
                        if (row.getId() == null) {
                            row.setId(UUID.randomUUID());
                        }
                        if (!rows.contains(row)) {
                            rows.add(row);
                        }
                        yield row;
                    }
                    case "markAllRead" -> {
                        int updated = 0;
                        for (UserNotification row : rows) {
                            if (row.getUserId().equals(args[0]) && row.getReadAt() == null) {
                                row.setReadAt((Instant) args[1]);
                                updated++;
                            }
                        }
                        yield updated;
                    }
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private static List<UserNotification> page(List<UserNotification> rows, UUID userId, Instant cursorAt, UUID cursorId, Pageable pageable) {
        return rows.stream()
                .filter(row -> row.getUserId().equals(userId))
                .filter(row -> cursorAt == null || row.getCreatedAt().isBefore(cursorAt)
                        || (row.getCreatedAt().equals(cursorAt) && row.getId().compareTo(cursorId) < 0))
                .sorted(Comparator.comparing(UserNotification::getCreatedAt).reversed().thenComparing(UserNotification::getId, Comparator.reverseOrder()))
                .limit(pageable.getPageSize())
                .toList();
    }

    private static final class Harness {
        final List<Budget> budgets = new ArrayList<>();
        final List<BudgetAlertState> states = new ArrayList<>();
        final List<com.expensio.backend.notifications.domain.UserNotification> notifications = new ArrayList<>();
        final Map<String, Long> spent = new java.util.HashMap<>();
        final List<UUID> evaluatedUsers = new ArrayList<>();
        final BudgetAlertService service;
        boolean forceDuplicate = false;
        boolean claimedBaseline = false;
        boolean failMonthList = false;
        final Map<String, Integer> calls = new java.util.HashMap<>();

        Harness() {
            NotificationService notificationService = new NotificationService(notificationRepository(notifications), Clock.systemUTC());
            service = new BudgetAlertService(budgetRepository(), alertRepository(), expenseProvider(), notificationService, Clock.systemUTC()) {
                @Override
                public void evaluateUserMonth(UUID userId, int year, int month) {
                    evaluatedUsers.add(userId);
                    super.evaluateUserMonth(userId, year, month);
                }
            };
        }

        Budget addBudget(UUID userId, String name, long amount, int month, int year) {
            Budget budget = new Budget(userId, name, "food", "food", amount, "INR", BudgetSource.INCOME, month, year, false, null);
            budget.setId(UUID.randomUUID());
            budgets.add(budget);
            return budget;
        }

        List<BudgetAlertState> statesFor(UUID budgetId) {
            return states.stream().filter(state -> state.getBudgetId().equals(budgetId)).toList();
        }

        BudgetRepository budgetRepository() {
            return (BudgetRepository) Proxy.newProxyInstance(
                    BudgetRepository.class.getClassLoader(),
                    new Class<?>[]{BudgetRepository.class},
                    (proxy, method, args) -> switch (method.getName()) {
                        case "findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc" -> budgets.stream()
                                .filter(budget -> budget.getUserId().equals(args[0])
                                        && budget.getYear() == (Integer) args[1]
                                        && budget.getMonth() == (Integer) args[2])
                                .toList();
                        case "findByYearAndMonth" -> {
                            if (failMonthList) {
                                throw new IllegalStateException("month list failed");
                            }
                            yield budgets.stream()
                                .filter(budget -> budget.getYear() == (Integer) args[0] && budget.getMonth() == (Integer) args[1])
                                .toList();
                        }
                        default -> throw new UnsupportedOperationException(method.getName());
                    });
        }

        BudgetAlertStateRepository alertRepository() {
            return (BudgetAlertStateRepository) Proxy.newProxyInstance(
                    BudgetAlertStateRepository.class.getClassLoader(),
                    new Class<?>[]{BudgetAlertStateRepository.class},
                    (proxy, method, args) -> {
                        calls.merge(method.getName(), 1, Integer::sum);
                        return switch (method.getName()) {
                        case "findByBudgetIdAndPeriodStartAndThreshold" -> states.stream()
                                .filter(state -> state.getBudgetId().equals(args[0])
                                        && state.getPeriodStart().equals(args[1])
                                        && state.getThreshold() == (Integer) args[2])
                                .findFirst();
                        case "insertIfAbsent" -> {
                            UUID budgetId = (UUID) args[1];
                            LocalDate periodStart = (LocalDate) args[2];
                            int threshold = (Integer) args[3];
                            boolean exists = states.stream().anyMatch(state -> state.getBudgetId().equals(budgetId)
                                    && state.getPeriodStart().equals(periodStart)
                                    && state.getThreshold() == threshold);
                            if (exists || forceDuplicate) {
                                yield 0;
                            }
                            BudgetAlertState state = new BudgetAlertState(budgetId, periodStart, threshold, (Instant) args[4]);
                            state.setId((UUID) args[0]);
                            states.add(state);
                            yield 1;
                        }
                        case "baselineClaimCount" -> claimedBaseline ? 1L : 0L;
                        case "claimBaseline" -> claimedBaseline ? 0 : (claimedBaseline = true) ? 1 : 0;
                        case "findByBudgetIdInAndPeriodStart" -> {
                            @SuppressWarnings("unchecked")
                            Collection<UUID> ids = (Collection<UUID>) args[0];
                            LocalDate periodStart = (LocalDate) args[1];
                            yield states.stream()
                                    .filter(state -> ids.contains(state.getBudgetId()) && state.getPeriodStart().equals(periodStart))
                                    .toList();
                        }
                        case "insertAllIfAbsent" -> {
                            @SuppressWarnings("unchecked")
                            List<BudgetAlertState> rows = (List<BudgetAlertState>) args[0];
                            List<BudgetAlertState> inserted = new ArrayList<>();
                            for (BudgetAlertState row : rows) {
                                boolean exists = states.stream().anyMatch(state -> state.getBudgetId().equals(row.getBudgetId())
                                        && state.getPeriodStart().equals(row.getPeriodStart())
                                        && state.getThreshold() == row.getThreshold());
                                if (exists || forceDuplicate) {
                                    continue;
                                }
                                if (row.getId() == null) {
                                    row.setId(UUID.randomUUID());
                                }
                                states.add(row);
                                inserted.add(row);
                            }
                            yield inserted;
                        }
                        case "deleteByIdIn" -> {
                            @SuppressWarnings("unchecked")
                            Collection<UUID> ids = (Collection<UUID>) args[0];
                            states.removeIf(state -> ids.contains(state.getId()));
                            yield ids.size();
                        }
                        case "delete" -> {
                            states.remove(args[0]);
                            yield null;
                        }
                        default -> throw new UnsupportedOperationException(method.getName());
                        };
                    });
        }

        BudgetExpenseProvider expenseProvider() {
            return new BudgetExpenseProvider() {
                @Override
                public Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month) {
                    Map<UUID, Long> result = new java.util.HashMap<>();
                    for (Budget budget : budgets) {
                        if (budget.getUserId().equals(userId) && budget.getYear() == year && budget.getMonth() == month) {
                            result.put(budget.getId(), spent.getOrDefault(key(month, budget.getId()), 0L));
                        }
                    }
                    return result;
                }

                @Override
                public long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source) {
                    return 0L;
                }
            };
        }
    }
}
