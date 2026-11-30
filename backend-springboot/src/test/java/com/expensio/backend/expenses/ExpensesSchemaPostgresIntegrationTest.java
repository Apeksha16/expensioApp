package com.expensio.backend.expenses;

import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.ExpenseParticipant;
import com.expensio.backend.expenses.domain.ParticipantRole;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.domain.SettlementStatus;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.friends.domain.Participant;
import com.expensio.backend.friends.domain.ParticipantKind;
import com.expensio.backend.friends.repository.ParticipantRepository;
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
class ExpensesSchemaPostgresIntegrationTest {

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
    private ExpenseRepository expenseRepository;

    @Autowired
    private ParticipantRepository friendsParticipantRepository;

    @Autowired
    private ExpenseParticipantRepository participantRepository;

    @Test
    @DisplayName("Database enforces positive expense amount and unique participant per expense")
    void database_EnforcesAmountCheckAndUniqueParticipant() {
        User user = userRepository.saveAndFlush(new User(null, "e0-" + UUID.randomUUID() + "@example.com", "Expense User"));
        friendsParticipantRepository.saveAndFlush(new Participant(user.getId(), ParticipantKind.USER));

        Expense invalid = new Expense(user.getId(), "Coffee", 0L, "INR", PaymentMode.CASH, "others", LocalDate.now(), false);
        assertThatThrownBy(() -> expenseRepository.saveAndFlush(invalid))
                .isInstanceOf(DataIntegrityViolationException.class);

        Expense valid = expenseRepository.saveAndFlush(
                new Expense(user.getId(), "Lunch", 50000L, "INR", PaymentMode.DEBIT_CARD, "food", LocalDate.now(), true));

        participantRepository.saveAndFlush(
                new ExpenseParticipant(valid.getId(), user.getId(), 50000L, ParticipantRole.CREATOR, SettlementStatus.UNSETTLED));

        ExpenseParticipant duplicate = new ExpenseParticipant(
                valid.getId(), user.getId(), 0L, ParticipantRole.PARTICIPANT, SettlementStatus.UNSETTLED);
        assertThatThrownBy(() -> participantRepository.saveAndFlush(duplicate))
                .isInstanceOf(DataIntegrityViolationException.class);
    }
}
