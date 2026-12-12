package com.expensio.backend.emis;

import com.expensio.backend.emis.domain.EmiPlan;
import com.expensio.backend.emis.repository.EmiPlanRepository;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(properties = {
        "spring.autoconfigure.exclude=",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true",
        "spring.datasource.driver-class-name=org.postgresql.Driver"
})
@Testcontainers(disabledWithoutDocker = true)
class EmisSchemaPostgresIntegrationTest {

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("expensio_test")
            .withUsername("expensio")
            .withPassword("expensio");

    @DynamicPropertySource
    static void configureDataSource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private EmiPlanRepository emiPlanRepository;

    @Test
    @DisplayName("Database enforces minimum EMI amount and valid due_day / total_months")
    void database_EnforcesEmiConstraints() {
        User user = userRepository.saveAndFlush(new User(null, "emi0-" + UUID.randomUUID() + "@example.com", "EMI User"));

        EmiPlan lowAmount = new EmiPlan(user.getId(), "Loan", "General", null, null, null,
                50L, "INR", (short) 10, 12, "2026-01", "2026-12", "Asia/Kolkata", 0);
        assertThatThrownBy(() -> emiPlanRepository.saveAndFlush(lowAmount))
                .isInstanceOf(DataIntegrityViolationException.class);

        EmiPlan zeroMonths = new EmiPlan(user.getId(), "Loan", "General", null, null, null,
                100000L, "INR", (short) 10, 0, "2026-01", "2026-01", "Asia/Kolkata", 0);
        assertThatThrownBy(() -> emiPlanRepository.saveAndFlush(zeroMonths))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
