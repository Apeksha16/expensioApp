package com.expensio.backend.budgets;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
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
class BudgetsSchemaPostgresIntegrationTest {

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
    private BudgetRepository budgetRepository;

    @Test
    @DisplayName("Database rejects non-positive amount and case-insensitive duplicate budget in same period")
    void database_EnforcesAmountCheckAndUniqueIndex() {
        User user = userRepository.saveAndFlush(new User(null, "b0-" + UUID.randomUUID() + "@example.com", "Budget User"));

        Budget invalid = new Budget(user.getId(), "Food", "food", "food", 0L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        assertThatThrownBy(() -> budgetRepository.saveAndFlush(invalid))
                .isInstanceOf(DataIntegrityViolationException.class);

        budgetRepository.saveAndFlush(new Budget(user.getId(), "Food", "Food", "food", 500000L, "INR", BudgetSource.INCOME, 11, 2026, false, null));

        Budget duplicate = new Budget(user.getId(), "Food Dup", "food", "food", 200000L, "INR", BudgetSource.INCOME, 11, 2026, false, null);
        assertThatThrownBy(() -> budgetRepository.saveAndFlush(duplicate))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
