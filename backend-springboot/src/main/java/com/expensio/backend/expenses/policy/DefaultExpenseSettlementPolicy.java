package com.expensio.backend.expenses.policy;

import com.expensio.backend.expenses.domain.SettlementStatus;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import org.springframework.stereotype.Service;

import java.util.UUID;

@Service
public class DefaultExpenseSettlementPolicy implements ExpenseSettlementPolicy {

    private final ExpenseParticipantRepository participantRepository;

    public DefaultExpenseSettlementPolicy(ExpenseParticipantRepository participantRepository) {
        this.participantRepository = participantRepository;
    }

    @Override
    public boolean hasSettledShares(UUID expenseId) {
        return participantRepository.findByExpenseId(expenseId).stream()
                .anyMatch(p -> p.getSettlementStatus() == SettlementStatus.SETTLED);
    }
}
