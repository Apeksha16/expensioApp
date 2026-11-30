package com.expensio.backend.expenses.repository;

import com.expensio.backend.expenses.domain.ExpenseParticipant;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface ExpenseParticipantRepository extends JpaRepository<ExpenseParticipant, UUID> {

    List<ExpenseParticipant> findByExpenseId(UUID expenseId);

    List<ExpenseParticipant> findByExpenseIdIn(Collection<UUID> expenseIds);

    Optional<ExpenseParticipant> findByExpenseIdAndUserId(UUID expenseId, UUID userId);

    void deleteByExpenseId(UUID expenseId);
}
