package com.expensio.backend.budgets;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.policy.DefaultBudgetExpenseProvider;
import com.expensio.backend.config.AppConfig;
import com.expensio.backend.config.CorsConfig;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.security.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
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

class BudgetsPhase0Test {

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
            DummyBudgetsController.class
    })
    static class TestConfig {
        @Bean
        ObjectMapper objectMapper() {
            ObjectMapper mapper = new ObjectMapper();
            mapper.registerModule(new JavaTimeModule());
            mapper.disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS);
            return mapper;
        }
    }

    @RestController
    @RequestMapping("/api/v1/budgets")
    static class DummyBudgetsController {
        @GetMapping("/ping")
        public Map<String, String> ping(@AuthenticationPrincipal UserPrincipal principal) {
            return Map.of("userId", principal.getUserId().toString());
        }
    }

    private static AnnotationConfigWebApplicationContext context;
    private static MockMvc mockMvc;
    private static JwtService jwtService;

    @BeforeAll
    static void setUpAll() {
        MockEnvironment env = new MockEnvironment()
                .withProperty("app.jwt.secret", "test_jwt_secret_key_minimum_256_bits_length_for_hmac_sha256_tests!")
                .withProperty("app.jwt.access-token-expiration-ms", "3600000")
                .withProperty("app.jwt.refresh-token-expiration-ms", "86400000")
                .withProperty("app.jwt.issuer", "expensio-api-test");

        context = new AnnotationConfigWebApplicationContext();
        context.setEnvironment(env);
        context.setServletContext(new MockServletContext());
        context.register(TestConfig.class);
        context.refresh();

        jwtService = context.getBean(JwtService.class);
        RequestIdFilter requestIdFilter = context.getBean(RequestIdFilter.class);

        mockMvc = MockMvcBuilders
                .webAppContextSetup(context)
                .addFilters(requestIdFilter)
                .apply(SecurityMockMvcConfigurers.springSecurity())
                .build();
    }

    @AfterAll
    static void tearDownAll() {
        if (context != null) {
            context.close();
        }
    }

    @Test
    @DisplayName("V8 migration script exists and defines budgets constraints and indexes")
    void v8MigrationScript_ValidatesSchema() throws Exception {
        ClassPathResource resource = new ClassPathResource("db/migration/V8__create_budgets_schema.sql");
        assertThat(resource.exists()).isTrue();
        try (InputStream is = resource.getInputStream()) {
            String sql = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            assertThat(sql).contains("CREATE TABLE budgets");
            assertThat(sql).contains("CREATE TABLE budget_carry_forward_log");
            assertThat(sql).contains("CREATE TABLE budget_audit_log");
            assertThat(sql).contains("CHECK (amount_minor > 0)");
            assertThat(sql).contains("CHECK (source IN ('INCOME', 'CASH'))");
            assertThat(sql).contains("uq_budgets_user_category_source_period");
            assertThat(sql).contains("uq_budget_carry_forward_target");
        }
    }

    @Test
    @DisplayName("BudgetsProperties and DefaultBudgetExpenseProvider have expected defaults")
    void propertiesAndStubDefaults() {
        BudgetsProperties props = new BudgetsProperties();
        assertThat(props.getDefaultIconId()).isEqualTo("others");
        assertThat(props.getDefaultCurrency()).isEqualTo("INR");
        assertThat(props.getNearLimitThresholdPercent()).isEqualTo(80);
        assertThat(props.getReservedCategories()).contains("others");
        assertThat(props.getIconAllowlist()).contains("food", "groceries", "others");

        DefaultBudgetExpenseProvider provider = new DefaultBudgetExpenseProvider();
        UUID userId = UUID.randomUUID();
        assertThat(provider.getSpentMinorByBudget(userId, 2026, 11)).isEmpty();
        assertThat(provider.getUnallocatedSpentMinorBySource(userId, 2026, 11, BudgetSource.INCOME)).isZero();
    }

    @Test
    @DisplayName("/api/v1/budgets/** requires APPLICATION JWT and rejects unauthenticated or ONBOARDING tokens")
    void budgetsSecurityFilterChain() throws Exception {
        mockMvc.perform(get("/api/v1/budgets/ping").contentType(MediaType.APPLICATION_JSON))
                .andExpect(status().isUnauthorized())
                .andExpect(jsonPath("$.code").value("UNAUTHORIZED"));

        UUID userId = UUID.randomUUID();
        String onboardingToken = jwtService.generateOnboardingToken(userId);
        mockMvc.perform(get("/api/v1/budgets/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + onboardingToken))
                .andExpect(status().isForbidden());

        String appToken = jwtService.generateAccessToken(userId);
        mockMvc.perform(get("/api/v1/budgets/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId.toString()));
    }
}
