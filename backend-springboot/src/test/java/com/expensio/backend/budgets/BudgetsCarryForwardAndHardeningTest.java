package com.expensio.backend.budgets;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.controller.BudgetController;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAuditLog;
import com.expensio.backend.budgets.domain.BudgetCarryForwardLog;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.repository.BudgetAuditLogRepository;
import com.expensio.backend.budgets.repository.BudgetCarryForwardLogRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.budgets.service.BudgetCarryForwardScheduler;
import com.expensio.backend.budgets.service.BudgetCarryForwardService;
import com.expensio.backend.budgets.service.BudgetCommandService;
import com.expensio.backend.budgets.service.BudgetReadService;
import com.expensio.backend.budgets.service.BudgetSourceService;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.onboarding.EmploymentType;
import com.expensio.backend.onboarding.UserEmployment;
import com.expensio.backend.onboarding.UserEmploymentRepository;
import com.expensio.backend.onboarding.UserFinancialProfile;
import com.expensio.backend.onboarding.UserFinancialProfileRepository;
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
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BudgetsCarryForwardAndHardeningTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Budget> budgets = new ConcurrentHashMap<>();
    private final List<BudgetCarryForwardLog> carryForwardLogs = new ArrayList<>();
    private final List<BudgetAuditLog> auditLogs = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);

    private long monthlyIncomeMinor = 10_000_00L;
    private long cashBalanceMinor = 5_000_00L;
    private BudgetsProperties properties;
    private BudgetCarryForwardService carryForwardService;
    private BudgetCarryForwardScheduler scheduler;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        budgets.clear();
        carryForwardLogs.clear();
        auditLogs.clear();
        activeCaller.set(USER_A);
        monthlyIncomeMinor = 10_000_00L;
        cashBalanceMinor = 5_000_00L;

        User userA = new User(null, "a@example.com", "User A");
        userA.setId(USER_A);
        users.put(USER_A, userA);

        User userB = new User(null, "b@example.com", "User B");
        userB.setId(USER_B);
        users.put(USER_B, userB);

        properties = new BudgetsProperties();
        properties.setMutationsPerMinute(4);

        BudgetSourceService sourceService = new BudgetSourceService(
                employmentRepoProxy(),
                financialProfileRepoProxy(),
                properties
        );

        BudgetExpenseProvider expenseProvider = new BudgetExpenseProvider() {
            @Override
            public Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month) {
                return Map.of();
            }

            @Override
            public long getUnallocatedSpentMinorBySource(UUID userId, int year, int month, BudgetSource source) {
                return 0L;
            }
        };

        Clock fixedClock = Clock.fixed(Instant.parse("2026-11-15T10:00:00Z"), ZoneOffset.UTC);
        FriendsRateLimiter rateLimiter = new FriendsRateLimiter();

        BudgetRepository budgetRepository = budgetRepoProxy();
        BudgetCarryForwardLogRepository logRepository = carryForwardLogRepoProxy();
        BudgetAuditLogRepository auditLogRepository = auditRepoProxy();
        UserRepository userRepository = userRepoProxy();

        BudgetReadService readService = new BudgetReadService(budgetRepository, sourceService, expenseProvider, properties, fixedClock);
        BudgetCommandService commandService = new BudgetCommandService(
                userRepository, budgetRepository, auditLogRepository, sourceService, expenseProvider, readService, properties, rateLimiter);
        carryForwardService = new BudgetCarryForwardService(
                userRepository, budgetRepository, logRepository, auditLogRepository, sourceService, expenseProvider, properties, rateLimiter, fixedClock);
        scheduler = new BudgetCarryForwardScheduler(budgetRepository, carryForwardService, fixedClock);

        BudgetController controller = new BudgetController(readService, commandService, carryForwardService);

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

        mockMvc = MockMvcBuilders.standaloneSetup(controller)
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("POST /api/v1/budgets/carry-forward creates next-month budgets with originalBudgetId and audit log")
    void carryForwardCreatesNextMonthBudgetsAndAuditLog() throws Exception {
        Budget food = seedBudget(USER_A, "Food", "food", "food", BudgetSource.INCOME, 2026, 11, 3_000_00L, true);
        seedBudget(USER_A, "Rent", "rent", "rent", BudgetSource.CASH, 2026, 11, 2_000_00L, false);

        mockMvc.perform(post("/api/v1/budgets/carry-forward")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "month": 11,
                                  "year": 2026
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.sourceMonth").value(11))
                .andExpect(jsonPath("$.data.sourceYear").value(2026))
                .andExpect(jsonPath("$.data.targetMonth").value(12))
                .andExpect(jsonPath("$.data.targetYear").value(2026))
                .andExpect(jsonPath("$.data.createdCount").value(1))
                .andExpect(jsonPath("$.data.skippedDuplicateCount").value(0))
                .andExpect(jsonPath("$.data.skippedInsufficientFundsCount").value(0))
                .andExpect(jsonPath("$.data.results[0].originalBudgetId").value(food.getId().toString()))
                .andExpect(jsonPath("$.data.results[0].status").value("CREATED"));

        List<Budget> decBudgets = budgets.values().stream()
                .filter(b -> b.getYear() == 2026 && b.getMonth() == 12)
                .toList();
        assertThat(decBudgets).hasSize(1);
        assertThat(decBudgets.get(0).getOriginalBudgetId()).isEqualTo(food.getId());
        assertThat(decBudgets.get(0).getAmountMinor()).isEqualTo(3_000_00L);
        assertThat(decBudgets.get(0).isCarryForward()).isTrue();
        assertThat(auditLogs).anyMatch(log -> "BUDGET_CARRY_FORWARD_CREATED".equals(log.getAction()));
    }

    @Test
    @DisplayName("Carry forward skips duplicates on repeat calls and when target month already has matching budget")
    void carryForwardPreventsDuplicates() throws Exception {
        Budget food = seedBudget(USER_A, "Food", "food", "food", BudgetSource.INCOME, 2026, 11, 2_000_00L, true);
        seedBudget(USER_A, "Travel", "travel", "travel", BudgetSource.INCOME, 2026, 11, 1_500_00L, true);
        // Existing matching budget in December for travel
        seedBudget(USER_A, "Travel", "travel", "travel", BudgetSource.INCOME, 2026, 12, 1_500_00L, false);

        mockMvc.perform(post("/api/v1/budgets/carry-forward")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "month": 11,
                                  "year": 2026
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.createdCount").value(1))
                .andExpect(jsonPath("$.data.skippedDuplicateCount").value(1));

        // Repeat carry-forward for the same source month -> food is now skipped as duplicate too
        mockMvc.perform(post("/api/v1/budgets/carry-forward")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "month": 11,
                                  "year": 2026
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.createdCount").value(0))
                .andExpect(jsonPath("$.data.skippedDuplicateCount").value(2));

        long decFoodCount = budgets.values().stream()
                .filter(b -> b.getYear() == 2026 && b.getMonth() == 12 && "food".equals(b.getCategoryId()))
                .count();
        assertThat(decFoodCount).isEqualTo(1);
        assertThat(carryForwardLogs.stream()
                .filter(l -> l.getOriginalBudgetId().equals(food.getId()))
                .count()).isGreaterThanOrEqualTo(1);
    }

    @Test
    @DisplayName("Carry forward skips when target month funds are insufficient and leaves source month untouched")
    void carryForwardSkipsInsufficientFunds() throws Exception {
        // Monthly income is 10,000.00. Already allocated 8,500.00 in Dec; Nov budget is 3,000.00.
        Budget novFood = seedBudget(USER_A, "Food", "food", "food", BudgetSource.INCOME, 2026, 11, 3_000_00L, true);
        seedBudget(USER_A, "Rent", "rent", "rent", BudgetSource.INCOME, 2026, 12, 8_500_00L, false);

        mockMvc.perform(post("/api/v1/budgets/carry-forward")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "month": 11,
                                  "year": 2026
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.createdCount").value(0))
                .andExpect(jsonPath("$.data.skippedInsufficientFundsCount").value(1))
                .andExpect(jsonPath("$.data.results[0].originalBudgetId").value(novFood.getId().toString()))
                .andExpect(jsonPath("$.data.results[0].status").value("SKIPPED_INSUFFICIENT_FUNDS"));

        assertThat(budgets.get(novFood.getId())).isNotNull();
        long decFoodCount = budgets.values().stream()
                .filter(b -> b.getYear() == 2026 && b.getMonth() == 12 && "food".equals(b.getCategoryId()))
                .count();
        assertThat(decFoodCount).isZero();
    }

    @Test
    @DisplayName("BudgetCarryForwardScheduler carries forward previous month budgets on monthly run")
    void schedulerRunsMonthlyCarryForwardForPreviousMonth() {
        // Fixed clock is 2026-11-15 -> previous month is 2026-10 -> target is 2026-11
        Budget octUserA = seedBudget(USER_A, "Food", "food", "food", BudgetSource.INCOME, 2026, 10, 1_200_00L, true);
        Budget octUserB = seedBudget(USER_B, "Travel", "travel", "travel", BudgetSource.CASH, 2026, 10, 900_00L, true);

        scheduler.runMonthlyCarryForward();

        assertThat(budgets.values())
                .anyMatch(b -> b.getUserId().equals(USER_A)
                        && b.getYear() == 2026
                        && b.getMonth() == 11
                        && octUserA.getId().equals(b.getOriginalBudgetId()));
        assertThat(budgets.values())
                .anyMatch(b -> b.getUserId().equals(USER_B)
                        && b.getYear() == 2026
                        && b.getMonth() == 11
                        && octUserB.getId().equals(b.getOriginalBudgetId()));
    }

    @Test
    @DisplayName("Budget mutations enforce 429 RATE_LIMITED when per-minute limit is exceeded")
    void budgetMutationsEnforceRateLimit() throws Exception {
        for (int i = 0; i < 4; i++) {
            mockMvc.perform(post("/api/v1/budgets")
                            .contentType(MediaType.APPLICATION_JSON)
                            .content("""
                                    {
                                      "name": "Category %d",
                                      "categoryId": "cat-%d",
                                      "iconId": "food",
                                      "source": "INCOME",
                                      "amountMinor": 10000,
                                      "month": 11,
                                      "year": 2026,
                                      "carryForward": false
                                    }
                                    """.formatted(i, i)))
                    .andExpect(status().isCreated());
        }

        mockMvc.perform(post("/api/v1/budgets/carry-forward")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "month": 11,
                                  "year": 2026
                                }
                                """))
                .andExpect(status().isTooManyRequests())
                .andExpect(jsonPath("$.code").value("RATE_LIMITED"));
    }

    private Budget seedBudget(
            UUID userId,
            String name,
            String categoryId,
            String iconId,
            BudgetSource source,
            int year,
            int month,
            long amountMinor,
            boolean carryForward) {
        Budget budget = new Budget(userId, name, categoryId, iconId, amountMinor, "INR", source, month, year, carryForward, null);
        budget.setId(UUID.randomUUID());
        budgets.put(budget.getId(), budget);
        return budget;
    }

    private BudgetRepository budgetRepoProxy() {
        return (BudgetRepository) Proxy.newProxyInstance(
                BudgetRepository.class.getClassLoader(),
                new Class<?>[]{BudgetRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        Budget b = (Budget) args[0];
                        if (b.getId() == null) {
                            b.setId(UUID.randomUUID());
                        }
                        budgets.put(b.getId(), b);
                        yield b;
                    }
                    case "findById" -> Optional.ofNullable(budgets.get(args[0]));
                    case "findByUserIdAndYearAndMonthAndCarryForwardTrue" -> {
                        UUID uid = (UUID) args[0];
                        int year = (Integer) args[1];
                        int month = (Integer) args[2];
                        yield budgets.values().stream()
                                .filter(b -> b.getUserId().equals(uid)
                                        && b.getYear() == year
                                        && b.getMonth() == month
                                        && b.isCarryForward())
                                .toList();
                    }
                    case "findByYearAndMonthAndCarryForwardTrue" -> {
                        int year = (Integer) args[0];
                        int month = (Integer) args[1];
                        yield budgets.values().stream()
                                .filter(b -> b.getYear() == year && b.getMonth() == month && b.isCarryForward())
                                .toList();
                    }
                    case "findByUserIdAndYearAndMonthOrderByCreatedAtAsc" -> {
                        UUID uid = (UUID) args[0];
                        int year = (Integer) args[1];
                        int month = (Integer) args[2];
                        yield budgets.values().stream()
                                .filter(b -> b.getUserId().equals(uid) && b.getYear() == year && b.getMonth() == month)
                                .toList();
                    }
                    case "existsDuplicateInPeriod" -> {
                        UUID uid = (UUID) args[0];
                        String categoryId = (String) args[1];
                        BudgetSource source = (BudgetSource) args[2];
                        int year = (Integer) args[3];
                        int month = (Integer) args[4];
                        UUID excludeId = (UUID) args[5];
                        yield budgets.values().stream().anyMatch(b -> b.getUserId().equals(uid)
                                && b.getCategoryId().equalsIgnoreCase(categoryId)
                                && b.getSource() == source
                                && b.getYear() == year
                                && b.getMonth() == month
                                && (excludeId == null || !b.getId().equals(excludeId)));
                    }
                    case "sumAllocatedMinorBySourceAndPeriod" -> {
                        UUID uid = (UUID) args[0];
                        BudgetSource source = (BudgetSource) args[1];
                        int year = (Integer) args[2];
                        int month = (Integer) args[3];
                        UUID excludeId = (UUID) args[4];
                        yield budgets.values().stream()
                                .filter(b -> b.getUserId().equals(uid)
                                        && b.getSource() == source
                                        && b.getYear() == year
                                        && b.getMonth() == month
                                        && (excludeId == null || !b.getId().equals(excludeId)))
                                .mapToLong(Budget::getAmountMinor)
                                .sum();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented BudgetRepository method: " + method.getName());
                });
    }

    private BudgetCarryForwardLogRepository carryForwardLogRepoProxy() {
        return (BudgetCarryForwardLogRepository) Proxy.newProxyInstance(
                BudgetCarryForwardLogRepository.class.getClassLoader(),
                new Class<?>[]{BudgetCarryForwardLogRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "existsByOriginalBudgetIdAndTargetYearAndTargetMonth" -> {
                        UUID originalId = (UUID) args[0];
                        int targetYear = (Integer) args[1];
                        int targetMonth = (Integer) args[2];
                        yield carryForwardLogs.stream().anyMatch(l -> l.getOriginalBudgetId().equals(originalId)
                                && l.getTargetYear() == targetYear
                                && l.getTargetMonth() == targetMonth);
                    }
                    case "save", "saveAndFlush" -> {
                        BudgetCarryForwardLog log = (BudgetCarryForwardLog) args[0];
                        carryForwardLogs.add(log);
                        yield log;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented BudgetCarryForwardLogRepository method: " + method.getName());
                });
    }

    private BudgetAuditLogRepository auditRepoProxy() {
        return (BudgetAuditLogRepository) Proxy.newProxyInstance(
                BudgetAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{BudgetAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        BudgetAuditLog log = (BudgetAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException("Unimplemented BudgetAuditLogRepository method: " + method.getName());
                });
    }

    private UserRepository userRepoProxy() {
        return (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> {
                    if ("findByIdForUpdate".equals(method.getName())) {
                        return Optional.ofNullable(users.get(args[0]));
                    }
                    throw new UnsupportedOperationException("Unimplemented UserRepository method: " + method.getName());
                });
    }

    private UserEmploymentRepository employmentRepoProxy() {
        return (UserEmploymentRepository) Proxy.newProxyInstance(
                UserEmploymentRepository.class.getClassLoader(),
                new Class<?>[]{UserEmploymentRepository.class},
                (proxy, method, args) -> {
                    if ("findById".equals(method.getName()) || "findByUserId".equals(method.getName())) {
                        UUID uid = (UUID) args[0];
                        UserEmployment emp = new UserEmployment(uid, EmploymentType.SALARIED, monthlyIncomeMinor, "INR");
                        return Optional.of(emp);
                    }
                    throw new UnsupportedOperationException("Unimplemented UserEmploymentRepository method: " + method.getName());
                });
    }

    private UserFinancialProfileRepository financialProfileRepoProxy() {
        return (UserFinancialProfileRepository) Proxy.newProxyInstance(
                UserFinancialProfileRepository.class.getClassLoader(),
                new Class<?>[]{UserFinancialProfileRepository.class},
                (proxy, method, args) -> {
                    if ("findById".equals(method.getName()) || "findByUserId".equals(method.getName())) {
                        UUID uid = (UUID) args[0];
                        UserFinancialProfile fp = new UserFinancialProfile(uid, cashBalanceMinor, 0L, "INR");
                        return Optional.of(fp);
                    }
                    throw new UnsupportedOperationException("Unimplemented UserFinancialProfileRepository method: " + method.getName());
                });
    }
}
