package com.expensio.backend.expenses;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.config.AppConfig;
import com.expensio.backend.config.CorsConfig;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.exception.ExpenseApiException;
import com.expensio.backend.expenses.exception.ExpenseErrorCode;
import com.expensio.backend.security.*;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Import;
import org.springframework.core.io.ClassPathResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.mock.web.MockServletContext;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.test.web.servlet.setup.SecurityMockMvcConfigurers;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.context.support.AnnotationConfigWebApplicationContext;
import org.springframework.web.servlet.config.annotation.EnableWebMvc;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class ExpensesPhase0Test {

    @Configuration
    @EnableWebMvc
    @EnableConfigurationProperties(JwtProperties.class)
    @Import({
            SecurityConfig.class,
            AppConfig.class,
            CorsConfig.class,
            JwtService.class,
            JwtAuthenticationFilter.class,
            JwtAuthenticationEntryPoint.class,
            RequestIdFilter.class,
            GlobalExceptionHandler.class,
            DummyExpensesController.class
    })
    static class TestSecurityConfig {
        @Bean
        JwtProperties jwtProperties() {
            JwtProperties props = new JwtProperties();
            props.setSecret("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef");
            props.setIssuer("expensio-test");
            props.setAccessTokenExpirationMs(600_000L);
            return props;
        }
    }

    @RestController
    @RequestMapping({"/v1/expenses", "/api/v1/expenses"})
    static class DummyExpensesController {
        @GetMapping("/ping")
        Map<String, Object> ping(@AuthenticationPrincipal UserPrincipal principal) {
            return Map.of("userId", principal.getUserId().toString());
        }

        @GetMapping("/future-error")
        void futureError() {
            throw new ExpenseApiException(ExpenseErrorCode.FUTURE_DATE_NOT_ALLOWED);
        }
    }

    private static AnnotationConfigWebApplicationContext context;
    private static MockMvc mockMvc;
    private static JwtService jwtService;

    @BeforeAll
    static void setUp() {
        context = new AnnotationConfigWebApplicationContext();
        context.setServletContext(new MockServletContext());
        MockEnvironment env = new MockEnvironment()
                .withProperty("app.jwt.secret", "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef")
                .withProperty("app.jwt.issuer", "expensio-test")
                .withProperty("app.jwt.access-token-expiration-ms", "600000");
        context.setEnvironment(env);
        context.register(TestSecurityConfig.class);
        context.refresh();

        mockMvc = MockMvcBuilders.webAppContextSetup(context)
                .apply(SecurityMockMvcConfigurers.springSecurity())
                .build();
        jwtService = context.getBean(JwtService.class);
    }

    @AfterAll
    static void tearDown() {
        if (context != null) {
            context.close();
        }
    }

    @Test
    @DisplayName("Expenses routes require APPLICATION JWT role and reject ONBOARDING or unauthenticated callers")
    void securityChain_ProtectsExpensesEndpoints() throws Exception {
        mockMvc.perform(get("/v1/expenses/ping"))
                .andExpect(status().isUnauthorized());

        mockMvc.perform(get("/api/v1/expenses/ping"))
                .andExpect(status().isUnauthorized());

        UUID userId = UUID.randomUUID();
        String onboardingToken = jwtService.generateOnboardingToken(userId);
        mockMvc.perform(get("/v1/expenses/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + onboardingToken))
                .andExpect(status().isForbidden());

        String appToken = jwtService.generateAccessToken(userId);
        mockMvc.perform(get("/v1/expenses/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId.toString()));

        mockMvc.perform(get("/api/v1/expenses/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId.toString()));
    }

    @Test
    @DisplayName("GlobalExceptionHandler maps ExpenseApiException to stable code and HTTP status")
    void exceptionHandler_MapsExpenseApiException() throws Exception {
        UUID userId = UUID.randomUUID();
        String appToken = jwtService.generateAccessToken(userId);

        mockMvc.perform(get("/v1/expenses/future-error")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("FUTURE_DATE_NOT_ALLOWED"));
    }

    @Test
    @DisplayName("V9 expenses migration and ExpensesProperties defaults are present and valid")
    void migrationAndProperties_AreValid() throws Exception {
        ClassPathResource migration = new ClassPathResource("db/migration/V9__create_expenses_schema.sql");
        assertThat(migration.exists()).isTrue();
        try (InputStream is = migration.getInputStream()) {
            String sql = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS expenses");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS expense_participants");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS expense_idempotency_keys");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS expense_audit_logs");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS expense_outbox_events");
            assertThat(sql).contains("uq_expense_participants_expense_user");
        }

        ExpensesProperties props = new ExpensesProperties();
        assertThat(props.resolveBudgetSource(PaymentMode.CASH)).isEqualTo(BudgetSource.CASH);
        assertThat(props.resolveBudgetSource(PaymentMode.DEBIT_CARD)).isEqualTo(BudgetSource.INCOME);
        assertThat(props.resolveBudgetSource(PaymentMode.CREDIT_CARD)).isEqualTo(BudgetSource.INCOME);
    }
}
