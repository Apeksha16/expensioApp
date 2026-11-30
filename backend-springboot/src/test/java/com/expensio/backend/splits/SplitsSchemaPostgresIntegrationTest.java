package com.expensio.backend.splits;

import com.expensio.backend.friends.domain.Participant;
import com.expensio.backend.friends.domain.ParticipantKind;
import com.expensio.backend.friends.repository.ParticipantRepository;
import com.expensio.backend.splits.domain.SplitExpense;
import com.expensio.backend.splits.domain.SplitMethod;
import com.expensio.backend.splits.domain.SplitShare;
import com.expensio.backend.splits.repository.SplitExpenseRepository;
import com.expensio.backend.splits.repository.SplitShareRepository;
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

import java.time.LocalDate;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThatThrownBy;

@SpringBootTest(properties = {
        "spring.autoconfigure.exclude=",
        "spring.jpa.hibernate.ddl-auto=validate",
        "spring.flyway.enabled=true",
        "spring.datasource.driver-class-name=org.postgresql.Driver"
})
@Testcontainers(disabledWithoutDocker = true)
class SplitsSchemaPostgresIntegrationTest {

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
    private ParticipantRepository participantRepository;

    @Autowired
    private SplitExpenseRepository splitExpenseRepository;

    @Autowired
    private SplitShareRepository splitShareRepository;

    @Test
    @DisplayName("Database enforces positive total and unique share per participant per split expense")
    void database_EnforcesChecksAndUniqueShare() {
        User user = userRepository.saveAndFlush(new User(null, "s0-" + UUID.randomUUID() + "@example.com", "Split User"));
        Participant p = participantRepository.saveAndFlush(new Participant(user.getId(), ParticipantKind.USER));

        SplitExpense invalid = new SplitExpense(null, user.getId(), p.getId(), "Zero", 0L, "INR", SplitMethod.EQUAL, LocalDate.now(), null, null, null);
        assertThatThrownBy(() -> splitExpenseRepository.saveAndFlush(invalid))
                .isInstanceOf(DataIntegrityViolationException.class);

        SplitExpense valid = splitExpenseRepository.saveAndFlush(
                new SplitExpense(null, user.getId(), p.getId(), "Dinner", 50000L, "INR", SplitMethod.EQUAL, LocalDate.now(), null, null, null));

        splitShareRepository.saveAndFlush(new SplitShare(valid.getId(), p.getId(), 50000L, null, null));

        SplitShare duplicate = new SplitShare(valid.getId(), p.getId(), 0L, null, null);
        assertThatThrownBy(() -> splitShareRepository.saveAndFlush(duplicate))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
