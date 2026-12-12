package com.expensio.backend.budgets;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.controller.BudgetController;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.budgets.service.BudgetReadService;
import com.expensio.backend.budgets.service.BudgetSourceService;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.onboarding.EmploymentType;
import com.expensio.backend.onboarding.UserEmployment;
import com.expensio.backend.onboarding.UserEmploymentRepository;
import com.expensio.backend.onboarding.UserFinancialProfile;
import com.expensio.backend.onboarding.UserFinancialProfileRepository;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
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

import static org.hamcrest.Matchers.hasSize;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class BudgetsReadServiceAndControllerTest {

    private static final UUID USER_ID = UUID.fromString("11111111-1111-1111-1111-111111111111");

    private final List<Budget> storedBudgets = new ArrayList<>();
    private final Map<UUID, Long> spentByBudget = new HashMap<>();
    private long unallocatedIncome = 0L;
    private long unallocatedCash = 0L;
    private UserEmployment employment;
    private UserFinancialProfile financialProfile;
    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        storedBudgets.clear();
        spentByBudget.clear();
        unallocatedIncome = 0L;
        unallocatedCash = 0L;

        employment = new UserEmployment(USER_ID, EmploymentType.SALARIED, 5_000_000L, "INR"); // ₹50,000
        financialProfile = new UserFinancialProfile(USER_ID, 1_000_000L, 0L, "INR"); // ₹10,000 cash

        BudgetsProperties properties = new BudgetsProperties();
        BudgetSourceService sourceService = new BudgetSourceService(
                employmentRepoProxy(),
                financialProfileRepoProxy(),
                properties
        );

        BudgetExpenseProvider expenseProvider = new BudgetExpenseProvider() {
            @Override
            public Map<UUID, Long> getSpentMinorByBudget(UUID userId, int year, int month) {
                return spentByBudget;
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

        mockMvc = MockMvcBuilders
                .standaloneSetup(new BudgetController(readService, null))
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
                        return new UserPrincipal(USER_ID);
                    }
                })
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("GET /api/v1/budgets computes statuses, independent source summaries, Others, and ₹50k/₹16k/₹32k math")
    void listBudgets_ComputesStatusesAndSourceSummaries() throws Exception {
        // ₹16,000 allocated on INCOME across 2 budgets + ₹32,000 unallocated -> ₹2,000 remaining unallocated
        Budget b1 = new Budget(USER_ID, "Food", "food", "food", 1_000_000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        b1.setId(UUID.randomUUID());
        Budget b2 = new Budget(USER_ID, "Bills", "bills", "bills", 600_000L, "INR", BudgetSource.INCOME, 11, 2026, true, null);
        b2.setId(UUID.randomUUID());
        Budget hidden = new Budget(UUID.fromString("22222222-2222-2222-2222-222222222222"), "Secret", "rent", "rent", 100L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        hidden.setId(UUID.randomUUID());
        storedBudgets.add(hidden);
        Budget b3 = new Budget(USER_ID, "Coffee", "coffee", "food", 200_000L, "INR", BudgetSource.CASH, 11, 2026, false, null);
        b3.setId(UUID.randomUUID());
        Budget b4 = new Budget(USER_ID, "Snacks", "snacks", "food", 100_000L, "INR", BudgetSource.CASH, 11, 2026, false, null);
        b4.setId(UUID.randomUUID());
        storedBudgets.addAll(List.of(b1, b2, b3, b4));

        spentByBudget.put(b1.getId(), 500_000L);  // 50% -> WITHIN_BUDGET
        spentByBudget.put(b2.getId(), 540_000L);  // 90% -> NEAR_LIMIT
        spentByBudget.put(b3.getId(), 200_000L);  // 100% -> EXHAUSTED
        spentByBudget.put(b4.getId(), 150_000L);  // 150% -> OVERSPENT (visualFill capped at 100)
        unallocatedIncome = 3_200_000L; // ₹32,000
        unallocatedCash = 100_000L;     // ₹1,000

        mockMvc.perform(get("/api/v1/budgets")
                        .param("month", "11")
                        .param("year", "2026")
                        .contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.month").value(11))
                .andExpect(jsonPath("$.data.year").value(2026))
                .andExpect(jsonPath("$.data.budgets", hasSize(4)))
                .andExpect(jsonPath("$.data.budgets[0].status").value("WITHIN_BUDGET"))
                .andExpect(jsonPath("$.data.budgets[1].status").value("NEAR_LIMIT"))
                .andExpect(jsonPath("$.data.budgets[2].status").value("EXHAUSTED"))
                .andExpect(jsonPath("$.data.budgets[3].status").value("OVERSPENT"))
                .andExpect(jsonPath("$.data.budgets[3].progressPercent").value(150.0))
                .andExpect(jsonPath("$.data.budgets[3].visualFillPercent").value(100.0))
                .andExpect(jsonPath("$.data.budgets[3].overspentMinor").value(50_000))
                .andExpect(jsonPath("$.data.incomeSummary.totalAvailableMinor").value(5_000_000))
                .andExpect(jsonPath("$.data.incomeSummary.allocatedMinor").value(1_600_000))
                .andExpect(jsonPath("$.data.incomeSummary.unallocatedExpensesMinor").value(3_200_000))
                .andExpect(jsonPath("$.data.incomeSummary.unallocatedAmountMinor").value(200_000))
                .andExpect(jsonPath("$.data.cashSummary.totalAvailableMinor").value(1_000_000))
                .andExpect(jsonPath("$.data.cashSummary.allocatedMinor").value(300_000))
                .andExpect(jsonPath("$.data.cashSummary.unallocatedExpensesMinor").value(100_000))
                .andExpect(jsonPath("$.data.cashSummary.unallocatedAmountMinor").value(600_000))
                .andExpect(jsonPath("$.data.others.totalUnallocatedExpensesMinor").value(3_300_000))
                .andExpect(jsonPath("$.data.combinedOverview.totalUnallocatedAmountMinor").value(800_000));
    }

    @Test
    @DisplayName("GET /api/v1/budgets rejects invalid month and GET /metadata returns categories and allowlist")
    void invalidMonthAndMetadata() throws Exception {
        mockMvc.perform(get("/api/v1/budgets").param("month", "13").param("year", "2026"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.code").value("INVALID_MONTH_YEAR"));

        mockMvc.perform(get("/api/v1/budgets/metadata"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.categories", hasSize(24)))
                .andExpect(jsonPath("$.data.reservedCategories[0]").value("others"))
                .andExpect(jsonPath("$.data.defaultIconId").value("others"));
    }

    private BudgetRepository budgetRepoProxy() {
        return (BudgetRepository) Proxy.newProxyInstance(
                BudgetRepository.class.getClassLoader(), new Class<?>[]{BudgetRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc" -> storedBudgets.stream()
                            .filter(budget -> budget.getUserId().equals(args[0]))
                            .toList();
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private UserEmploymentRepository employmentRepoProxy() {
        return (UserEmploymentRepository) Proxy.newProxyInstance(
                UserEmploymentRepository.class.getClassLoader(), new Class<?>[]{UserEmploymentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Optional.ofNullable(employment);
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }

    private UserFinancialProfileRepository financialProfileRepoProxy() {
        return (UserFinancialProfileRepository) Proxy.newProxyInstance(
                UserFinancialProfileRepository.class.getClassLoader(), new Class<?>[]{UserFinancialProfileRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findById" -> Optional.ofNullable(financialProfile);
                    default -> throw new UnsupportedOperationException(method.getName());
                });
    }
}
