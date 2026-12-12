package com.expensio.backend.emis;

import com.expensio.backend.config.AppConfig;
import com.expensio.backend.config.CorsConfig;
import com.expensio.backend.emis.config.EmisProperties;
import com.expensio.backend.emis.exception.EmiApiException;
import com.expensio.backend.emis.exception.EmiErrorCode;
import com.expensio.backend.exception.GlobalExceptionHandler;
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

class EmisPhase0Test {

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
            DummyEmisController.class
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
    @RequestMapping({"/api/v1/emis", "/v1/emis"})
    static class DummyEmisController {
        @GetMapping("/ping")
        Map<String, Object> ping(@AuthenticationPrincipal UserPrincipal principal) {
            return Map.of("userId", principal.getUserId().toString());
        }

        @GetMapping("/already-paid")
        void alreadyPaid() {
            throw new EmiApiException(EmiErrorCode.ALREADY_PAID);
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
        if (context != null) context.close();
    }

    @Test
    @DisplayName("EMIs routes require APPLICATION JWT role and reject ONBOARDING or unauthenticated callers")
    void securityChain_ProtectsEmisEndpoints() throws Exception {
        mockMvc.perform(get("/api/v1/emis/ping"))
                .andExpect(status().isUnauthorized());

        UUID userId = UUID.randomUUID();
        String onboardingToken = jwtService.generateOnboardingToken(userId);
        mockMvc.perform(get("/api/v1/emis/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + onboardingToken))
                .andExpect(status().isForbidden());

        String appToken = jwtService.generateAccessToken(userId);
        mockMvc.perform(get("/api/v1/emis/ping")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken)
                        .accept(MediaType.APPLICATION_JSON))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.userId").value(userId.toString()));
    }

    @Test
    @DisplayName("GlobalExceptionHandler maps EmiApiException and V12 migration exists")
    void exceptionHandlerAndMigration_AreValid() throws Exception {
        UUID userId = UUID.randomUUID();
        String appToken = jwtService.generateAccessToken(userId);

        mockMvc.perform(get("/api/v1/emis/already-paid")
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + appToken))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_PAID"));

        ClassPathResource migration = new ClassPathResource("db/migration/V14__create_emis_schema.sql");
        assertThat(migration.exists()).isTrue();
        try (InputStream is = migration.getInputStream()) {
            String sql = new String(is.readAllBytes(), StandardCharsets.UTF_8);
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS emi_plans");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS emi_installments");
            assertThat(sql).contains("CREATE TABLE IF NOT EXISTS emi_payments");
            assertThat(sql).contains("uq_emi_payments_active_installment");
        }

        EmisProperties props = new EmisProperties();
        assertThat(props.getMinAmountMinor()).isEqualTo(100L);
        assertThat(props.getMaxTotalMonths()).isEqualTo(360);
    }
}
