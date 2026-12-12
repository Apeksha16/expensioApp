package com.expensio.backend.subscriptions;

import com.expensio.backend.subscriptions.domain.Subscription;
import com.expensio.backend.subscriptions.repository.SubscriptionRepository;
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
class SubscriptionsSchemaPostgresIntegrationTest {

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
    private SubscriptionRepository subscriptionRepository;

    @Test
    @DisplayName("Database enforces minimum ₹1 amount and billing day 1..31")
    void database_EnforcesSubscriptionConstraints() {
        User user = userRepository.saveAndFlush(new User(null, "sub0-" + UUID.randomUUID() + "@example.com", "Sub User"));

        Subscription lowAmount = new Subscription(user.getId(), "Too Cheap", 50L, "INR", "Others", null, (short) 15, "Asia/Kolkata");
        assertThatThrownBy(() -> subscriptionRepository.saveAndFlush(lowAmount))
                .isInstanceOf(DataIntegrityViolationException.class);

        Subscription badDay = new Subscription(user.getId(), "Bad Day", 49900L, "INR", "Others", null, (short) 32, "Asia/Kolkata");
        assertThatThrownBy(() -> subscriptionRepository.saveAndFlush(badDay))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
