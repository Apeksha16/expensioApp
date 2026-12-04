package com.expensio.backend.budgets;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.controller.BudgetController;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAuditLog;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.repository.BudgetAuditLogRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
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
import static org.hamcrest.Matchers.containsString;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BudgetsCommandServiceAndControllerTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Budget> budgets = new ConcurrentHashMap<>();
    private final List<BudgetAuditLog> auditLogs = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);

    private long unallocatedIncome = 0L;
    private long unallocatedCash = 0L;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        budgets.clear();
        auditLogs.clear();
        activeCaller.set(USER_A);
        unallocatedIncome = 0L;
        unallocatedCash = 0L;

        User userA = new User(null, "a@example.com", "User A");
        userA.setId(USER_A);
        users.put(USER_A, userA);

        User userB = new User(null, "b@example.com", "User B");
        userB.setId(USER_B);
        users.put(USER_B, userB);

        BudgetsProperties properties = new BudgetsProperties();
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
                return source == BudgetSource.INCOME ? unallocatedIncome : unallocatedCash;
            }
        };

        BudgetReadService readService = new BudgetReadService(
                budgetRepoProxy(),
                sourceService,
                expenseProvider,
                properties,
                Clock.fixed(Instant.parse("2026-11-30T00:00:00Z"), ZoneOffset.UTC)
        );

        BudgetCommandService commandService = new BudgetCommandService(
                userRepoProxy(),
                budgetRepoProxy(),
                auditLogRepoProxy(),
                sourceService,
                expenseProvider,
                readService,
                properties,
                new FriendsRateLimiter()
        );

        mockMvc = MockMvcBuilders
                .standaloneSetup(new BudgetController(readService, commandService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(new HandlerMethodArgumentResolver() {
                    @Override
                    public boolean supportsParameter(MethodParameter parameter) {
                        return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                                && parameter.getParameterType().equals(UserPrincipal.class);
                    }

                    @Override
                    public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                                  NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                        return new UserPrincipal(activeCaller.get());
                    }
                })
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Enforces ₹50,000 / ₹16,000 / ₹32,000 unallocated funds scenario on create")
    void createBudget_EnforcesAvailableFundsWithUnallocatedExpenses() throws Exception {
        // Existing ₹16,000 allocated on INCOME + ₹32,000 unallocated expenses -> ₹2,000 available
        Budget existing = new Budget(USER_A, "Rent", "rent", "rent", 1_600_000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        existing.setId(UUID.randomUUID());
        budgets.put(existing.getId(), existing);
        unallocatedIncome = 3_200_000L;

        // ₹3,000 budget must be blocked with exact remaining amount
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Food","categoryId":"food","iconId":"food","amountMinor":300000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INSUFFICIENT_SOURCE_FUNDS"))
                .andExpect(jsonPath("$.message", containsString("200000")));

        // ₹2,000 budget succeeds
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Food","categoryId":"food","iconId":"food","amountMinor":200000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.data.allocatedMinor").value(200000))
                .andExpect(jsonPath("$.data.categoryId").value("food"));
    }

    @Test
    @DisplayName("Rejects reserved Others, invalid icon, duplicate budget, and non-owner mutations")
    void validationOwnershipAndLifecycle() throws Exception {
        // Reserved Others
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Others","categoryId":"others","iconId":"others","amountMinor":100000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("RESERVED_CATEGORY"));

        // Invalid icon
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Food","categoryId":"food","iconId":"bad_icon","amountMinor":100000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("INVALID_ICON"));

        // Valid create
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Food","categoryId":"food","iconId":"food","amountMinor":100000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isCreated());

        // Duplicate rejected
        mockMvc.perform(post("/api/v1/budgets")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {"name":"Food 2","categoryId":"FOOD","iconId":"food","amountMinor":50000,"source":"INCOME","month":11,"year":2026}
                                """))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("BUDGET_EXISTS"));

        UUID budgetId = budgets.keySet().iterator().next();

        // Non-owner edit & delete get 404
        activeCaller.set(USER_B);
        mockMvc.perform(patch("/api/v1/budgets/" + budgetId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Hijack\"}"))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value("BUDGET_NOT_FOUND"));

        mockMvc.perform(delete("/api/v1/budgets/" + budgetId))
                .andExpect(status().isNotFound());

        // Owner edit & delete succeed
        activeCaller.set(USER_A);
        mockMvc.perform(patch("/api/v1/budgets/" + budgetId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\":\"Groceries\",\"source\":\"CASH\",\"amountMinor\":300000,\"carryForward\":true}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("Groceries"))
                .andExpect(jsonPath("$.data.source").value("CASH"))
                .andExpect(jsonPath("$.data.carryForward").value(true));

        mockMvc.perform(delete("/api/v1/budgets/" + budgetId))
                .andExpect(status().isOk());

        assertThat(budgets).isEmpty();
        assertThat(auditLogs).extracting(BudgetAuditLog::getAction)
                .containsExactly("BUDGET_CREATED", "BUDGET_UPDATED", "BUDGET_DELETED");
    }

    private UserRepository userRepoProxy() {
        return (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(), new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByIdForUpdate", "findById" -> Optional.ofNullable(users.get((UUID) args[0]));
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private BudgetRepository budgetRepoProxy() {
        return (BudgetRepository) Proxy.newProxyInstance(
                BudgetRepository.class.getClassLoader(), new Class<?>[]{BudgetRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByIdForUpdate", "findById" -> Optional.ofNullable(budgets.get((UUID) args[0]));
                    case "existsDuplicateInPeriod" -> {
                        UUID uid = (UUID) args[0];
                        String cat = (String) args[1];
                        BudgetSource src = (BudgetSource) args[2];
                        int yr = (int) args[3];
                        int mo = (int) args[4];
                        UUID excl = (UUID) args[5];
                        yield budgets.values().stream().anyMatch(b -> b.getUserId().equals(uid)
                                && b.getCategoryId().equalsIgnoreCase(cat)
                                && b.getSource() == src
                                && b.getYear() == yr
                                && b.getMonth() == mo
                                && (excl == null || !b.getId().equals(excl)));
                    }
                    case "sumAllocatedMinorBySourceAndPeriod" -> {
                        UUID uid = (UUID) args[0];
                        BudgetSource src = (BudgetSource) args[1];
                        int yr = (int) args[2];
                        int mo = (int) args[3];
                        UUID excl = (UUID) args[4];
                        yield budgets.values().stream()
                                .filter(b -> b.getUserId().equals(uid)
                                        && b.getSource() == src
                                        && b.getYear() == yr
                                        && b.getMonth() == mo
                                        && (excl == null || !b.getId().equals(excl)))
                                .mapToLong(Budget::getAmountMinor)
                                .sum();
                    }
                    case "saveAndFlush", "save" -> {
                        Budget b = (Budget) args[0];
                        if (b.getId() == null) b.setId(UUID.randomUUID());
                        budgets.put(b.getId(), b);
                        yield b;
                    }
                    case "delete" -> {
                        budgets.remove(((Budget) args[0]).getId());
                        yield null;
                    }
                    case "flush" -> null;
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private BudgetAuditLogRepository auditLogRepoProxy() {
        return (BudgetAuditLogRepository) Proxy.newProxyInstance(
                BudgetAuditLogRepository.class.getClassLoader(), new Class<?>[]{BudgetAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        BudgetAuditLog log = (BudgetAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException(method.getName());
                });
    }

    private UserEmploymentRepository employmentRepoProxy() {
        return (UserEmploymentRepository) Proxy.newProxyInstance(
                UserEmploymentRepository.class.getClassLoader(), new Class<?>[]{UserEmploymentRepository.class},
                (proxy, method, args) -> Optional.of(new UserEmployment((UUID) args[0], EmploymentType.SALARIED, 5_000_000L, "INR")));
    }

    private UserFinancialProfileRepository financialProfileRepoProxy() {
        return (UserFinancialProfileRepository) Proxy.newProxyInstance(
                UserFinancialProfileRepository.class.getClassLoader(), new Class<?>[]{UserFinancialProfileRepository.class},
                (proxy, method, args) -> Optional.of(new UserFinancialProfile((UUID) args[0], 1_000_000L, 0L, "INR")));
    }
}
