package com.expensio.backend.splits.policy;

import com.expensio.backend.expenses.domain.SettlementStatus;
import com.expensio.backend.expenses.policy.ExpenseSettlementPolicy;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.splits.domain.SplitExpense;
import com.expensio.backend.splits.domain.SplitExpenseStatus;
import com.expensio.backend.splits.domain.SplitPaymentStatus;
import com.expensio.backend.splits.domain.SplitShare;
import com.expensio.backend.splits.repository.SplitExpenseRepository;
import com.expensio.backend.splits.repository.SplitPaymentRepository;
import com.expensio.backend.splits.repository.SplitShareRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;
import java.util.UUID;

@Service
@Primary
public class SplitsExpenseSettlementPolicy implements ExpenseSettlementPolicy {

    private final ExpenseParticipantRepository participantRepository;
    private final SplitExpenseRepository splitExpenseRepository;
    private final SplitShareRepository splitShareRepository;
    private final SplitPaymentRepository splitPaymentRepository;

    public SplitsExpenseSettlementPolicy(ExpenseParticipantRepository participantRepository) {
        this(participantRepository, null, null, null);
    }

    @Autowired
    public SplitsExpenseSettlementPolicy(
            ExpenseParticipantRepository participantRepository,
            SplitExpenseRepository splitExpenseRepository,
            SplitShareRepository splitShareRepository,
            SplitPaymentRepository splitPaymentRepository) {
        this.participantRepository = participantRepository;
        this.splitExpenseRepository = splitExpenseRepository;
        this.splitShareRepository = splitShareRepository;
        this.splitPaymentRepository = splitPaymentRepository;
    }

    @Override
    @Transactional(readOnly = true)
    public boolean hasSettledShares(UUID expenseId) {
        boolean localSettled = participantRepository.findByExpenseId(expenseId).stream()
                .anyMatch(p -> p.getSettlementStatus() == SettlementStatus.SETTLED);
        if (localSettled) {
            return true;
        }
        if (splitExpenseRepository == null || splitShareRepository == null || splitPaymentRepository == null) {
            return false;
        }
        List<SplitExpense> linked = splitExpenseRepository.findByLinkedExpenseIdAndStatus(expenseId, SplitExpenseStatus.ACTIVE);
        for (SplitExpense se : linked) {
            for (SplitShare share : splitShareRepository.findBySplitExpenseId(se.getId())) {
                if (!share.getParticipantId().equals(se.getPayerParticipantId())) {
                    boolean hasSettlement = splitPaymentRepository.findBetween(se.getPayerParticipantId(), share.getParticipantId()).stream()
                            .anyMatch(p -> p.getStatus() == SplitPaymentStatus.CONFIRMED
                                    || p.getStatus() == SplitPaymentStatus.FORGIVEN
                                    || p.getStatus() == SplitPaymentStatus.PENDING);
                    if (hasSettlement) {
                        return true;
                    }
                }
            }
        }
        return false;
    }
}
