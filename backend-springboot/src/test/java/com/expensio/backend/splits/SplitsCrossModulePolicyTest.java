package com.expensio.backend.splits;

import com.expensio.backend.friends.policy.ObligationDecision;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.policy.SplitsObligationPolicy;
import com.expensio.backend.splits.repository.*;
import com.expensio.backend.splits.service.SplitBalanceService;
import com.expensio.backend.splits.service.SplitParticipantResolver;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;

import static org.assertj.core.api.Assertions.assertThat;

class SplitsCrossModulePolicyTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID GUEST_G = UUID.fromString("99999999-9999-9999-9999-999999999999");

    @Test
    @DisplayName("SplitsObligationPolicy blocks pair and guest removal when unsettled or pending, clears when settled")
    void obligationPolicy_BlocksUnsettledAndClearsWhenSettled() {
        List<SplitExpense> expenses = new ArrayList<>();
        List<SplitShare> shares = new ArrayList<>();
        List<SplitPayment> payments = new ArrayList<>();

        SplitExpense e = new SplitExpense(null, USER_A, USER_A, "Dinner", 20_000L, "INR",
                SplitMethod.EQUAL, LocalDate.of(2026, 11, 20), null, null, null);
        e.setId(UUID.randomUUID());
        expenses.add(e);
        shares.add(new SplitShare(e.getId(), USER_A, 10_000L, null, null));
        shares.add(new SplitShare(e.getId(), GUEST_G, 10_000L, null, null));

        SplitExpenseRepository expenseRepo = (SplitExpenseRepository) Proxy.newProxyInstance(
                SplitExpenseRepository.class.getClassLoader(),
                new Class<?>[]{SplitExpenseRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findInvolvingParticipant" -> {
                        UUID pid = (UUID) args[0];
                        yield expenses.stream().filter(x -> x.getPayerParticipantId().equals(pid)
                                || shares.stream().anyMatch(s -> s.getSplitExpenseId().equals(x.getId()) && s.getParticipantId().equals(pid))).toList();
                    }
                    case "findActiveBetween" -> {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        yield expenses.stream().filter(x ->
                                (x.getPayerParticipantId().equals(a) && shares.stream().anyMatch(s -> s.getParticipantId().equals(b)))
                                        || (x.getPayerParticipantId().equals(b) && shares.stream().anyMatch(s -> s.getParticipantId().equals(a)))).toList();
                    }
                    default -> List.of();
                });

        SplitShareRepository shareRepo = (SplitShareRepository) Proxy.newProxyInstance(
                SplitShareRepository.class.getClassLoader(),
                new Class<?>[]{SplitShareRepository.class},
                (proxy, method, args) -> shares);

        SplitPaymentRepository paymentRepo = (SplitPaymentRepository) Proxy.newProxyInstance(
                SplitPaymentRepository.class.getClassLoader(),
                new Class<?>[]{SplitPaymentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findInvolvingParticipant", "findBetween" -> payments;
                    default -> List.of();
                });

        SplitGroupRepository groupRepo = (SplitGroupRepository) Proxy.newProxyInstance(
                SplitGroupRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupRepository.class},
                (proxy, method, args) -> List.of());

        SplitGroupMemberRepository memberRepo = (SplitGroupMemberRepository) Proxy.newProxyInstance(
                SplitGroupMemberRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupMemberRepository.class},
                (proxy, method, args) -> false);

        SplitParticipantResolver resolver = new SplitParticipantResolver(null, null, null, null, memberRepo) {
            @Override
            public Map<UUID, ParticipantInfo> resolveAll(Collection<UUID> participantIds) {
                Map<UUID, ParticipantInfo> map = new HashMap<>();
                for (UUID id : participantIds) {
                    map.put(id, new ParticipantInfo(id, "User", id.equals(GUEST_G)));
                }
                return map;
            }
        };

        SplitBalanceService balanceService = new SplitBalanceService(
                expenseRepo, shareRepo, paymentRepo, groupRepo, memberRepo, resolver,
                Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC));

        SplitsObligationPolicy policy = new SplitsObligationPolicy(balanceService);

        // Unrelated pair (A, B) is CLEAR
        assertThat(policy.checkPair(USER_A, USER_B)).isEqualTo(ObligationDecision.CLEAR);
        // Pair (A, GUEST_G) and guest G are OUTSTANDING
        assertThat(policy.checkPair(USER_A, GUEST_G)).isEqualTo(ObligationDecision.OUTSTANDING);
        assertThat(policy.checkGuest(GUEST_G)).isEqualTo(ObligationDecision.OUTSTANDING);

        // Confirmed payment settles the 10,000 debt -> CLEAR
        payments.add(new SplitPayment(null, GUEST_G, USER_A, 10_000L, "INR",
                SplitPaymentMethod.CASH, SplitPaymentStatus.CONFIRMED, true, true, null, null, null, null));

        assertThat(policy.checkPair(USER_A, GUEST_G)).isEqualTo(ObligationDecision.CLEAR);
        assertThat(policy.checkGuest(GUEST_G)).isEqualTo(ObligationDecision.CLEAR);
    }
}
