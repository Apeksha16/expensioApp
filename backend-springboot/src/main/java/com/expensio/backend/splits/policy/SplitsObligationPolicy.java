package com.expensio.backend.splits.policy;

import com.expensio.backend.friends.policy.ObligationDecision;
import com.expensio.backend.friends.policy.SplitObligationPolicy;
import com.expensio.backend.splits.dto.SplitBalancesSummaryResponse;
import com.expensio.backend.splits.service.SplitBalanceService;
import org.springframework.context.annotation.Primary;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.UUID;

/**
 * Authoritative Splits-backed implementation of Friends' SplitObligationPolicy.
 * Replaces the fail-closed UNKNOWN stub once the Splits module is active.
 */
@Service
@Primary
public class SplitsObligationPolicy implements SplitObligationPolicy {

    private final SplitBalanceService balanceService;

    public SplitsObligationPolicy(SplitBalanceService balanceService) {
        this.balanceService = balanceService;
    }

    @Override
    @Transactional(readOnly = true)
    public ObligationDecision checkPair(UUID userA, UUID userB) {
        SplitBalanceService.PairBalanceState state = balanceService.computePairState(userA, userB);
        return state.hasAnyObligationOrPending() ? ObligationDecision.OUTSTANDING : ObligationDecision.CLEAR;
    }

    @Override
    @Transactional(readOnly = true)
    public ObligationDecision checkGuest(UUID guestId) {
        SplitBalancesSummaryResponse summary = balanceService.getBalances(guestId);
        boolean hasObligation = summary.youOweMinor() > 0L
                || summary.owedToYouMinor() > 0L
                || summary.pendingIncomingMinor() > 0L
                || summary.pendingOutgoingMinor() > 0L;
        return hasObligation ? ObligationDecision.OUTSTANDING : ObligationDecision.CLEAR;
    }
}
