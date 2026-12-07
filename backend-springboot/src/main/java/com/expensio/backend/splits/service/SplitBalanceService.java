package com.expensio.backend.splits.service;

import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.exception.SplitApiException;
import com.expensio.backend.splits.exception.SplitErrorCode;
import com.expensio.backend.splits.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;

@Service
public class SplitBalanceService {

    private final SplitExpenseRepository expenseRepository;
    private final SplitShareRepository shareRepository;
    private final SplitPaymentRepository paymentRepository;
    private final SplitGroupRepository groupRepository;
    private final SplitGroupMemberRepository groupMemberRepository;
    private final SplitParticipantResolver participantResolver;
    private final Clock clock;

    public SplitBalanceService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository groupMemberRepository,
            SplitParticipantResolver participantResolver) {
        this(expenseRepository, shareRepository, paymentRepository, groupRepository,
                groupMemberRepository, participantResolver, Clock.systemUTC());
    }

    @Autowired
    public SplitBalanceService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository groupMemberRepository,
            SplitParticipantResolver participantResolver,
            Clock clock) {
        this.expenseRepository = expenseRepository;
        this.shareRepository = shareRepository;
        this.paymentRepository = paymentRepository;
        this.groupRepository = groupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.participantResolver = participantResolver;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional(readOnly = true)
    public SplitBalancesSummaryResponse getBalances(UUID userId) {
        Instant now = Instant.now(clock);
        List<SplitExpense> expenses = expenseRepository.findInvolvingParticipant(userId, SplitExpenseStatus.ACTIVE);
        Map<UUID, Long> netByPerson = new HashMap<>();
        Map<UUID, Long> netByGroup = new HashMap<>();

        if (!expenses.isEmpty()) {
            List<UUID> expenseIds = expenses.stream().map(SplitExpense::getId).toList();
            Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
            for (SplitShare s : shareRepository.findBySplitExpenseIdIn(expenseIds)) {
                sharesByExpense.computeIfAbsent(s.getSplitExpenseId(), k -> new ArrayList<>()).add(s);
            }

            for (SplitExpense e : expenses) {
                List<SplitShare> shares = sharesByExpense.getOrDefault(e.getId(), List.of());
                if (e.getPayerParticipantId().equals(userId)) {
                    for (SplitShare s : shares) {
                        if (!s.getParticipantId().equals(userId)) {
                            netByPerson.merge(s.getParticipantId(), s.getShareMinor(), Long::sum);
                            if (e.getGroupId() != null) {
                                netByGroup.merge(e.getGroupId(), s.getShareMinor(), Long::sum);
                            }
                        }
                    }
                } else {
                    for (SplitShare s : shares) {
                        if (s.getParticipantId().equals(userId)) {
                            netByPerson.merge(e.getPayerParticipantId(), -s.getShareMinor(), Long::sum);
                            if (e.getGroupId() != null) {
                                netByGroup.merge(e.getGroupId(), -s.getShareMinor(), Long::sum);
                            }
                        }
                    }
                }
            }
        }

        Map<UUID, Long> pendingIncomingByPerson = new HashMap<>();
        Map<UUID, Long> pendingOutgoingByPerson = new HashMap<>();
        long totalPendingIncoming = 0L;
        long totalPendingOutgoing = 0L;

        for (SplitPayment p : paymentRepository.findInvolvingParticipant(userId)) {
            boolean isPayer = p.getPayerParticipantId().equals(userId);
            UUID other = isPayer ? p.getPayeeParticipantId() : p.getPayerParticipantId();

            if (p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN) {
                long delta = isPayer ? p.getAmountMinor() : -p.getAmountMinor();
                netByPerson.merge(other, delta, Long::sum);
                if (p.getGroupId() != null) {
                    netByGroup.merge(p.getGroupId(), delta, Long::sum);
                }
            } else if (p.getStatus() == SplitPaymentStatus.PENDING && (p.getExpiresAt() == null || p.getExpiresAt().isAfter(now))) {
                if (isPayer) {
                    pendingOutgoingByPerson.merge(other, p.getAmountMinor(), Long::sum);
                    totalPendingOutgoing += p.getAmountMinor();
                } else {
                    pendingIncomingByPerson.merge(other, p.getAmountMinor(), Long::sum);
                    totalPendingIncoming += p.getAmountMinor();
                }
            }
        }

        Set<UUID> peopleIds = new HashSet<>(netByPerson.keySet());
        peopleIds.addAll(pendingIncomingByPerson.keySet());
        peopleIds.addAll(pendingOutgoingByPerson.keySet());
        Map<UUID, SplitParticipantResolver.ParticipantInfo> infoMap = participantResolver.resolveAll(peopleIds);

        List<PersonBalanceDto> people = new ArrayList<>();
        long youOwe = 0L;
        long owedToYou = 0L;
        for (UUID pid : peopleIds) {
            long net = netByPerson.getOrDefault(pid, 0L);
            long pIn = pendingIncomingByPerson.getOrDefault(pid, 0L);
            long pOut = pendingOutgoingByPerson.getOrDefault(pid, 0L);
            if (net == 0L && pIn == 0L && pOut == 0L) {
                continue;
            }
            if (net < 0) youOwe += -net;
            if (net > 0) owedToYou += net;
            SplitParticipantResolver.ParticipantInfo info = infoMap.getOrDefault(
                    pid, new SplitParticipantResolver.ParticipantInfo(pid, "User", false));
            people.add(new PersonBalanceDto(pid, info.displayName(), info.isGuest(), net, pIn, pOut));
        }
        people.sort(Comparator.comparing(PersonBalanceDto::displayName));

        Map<UUID, SplitGroup> groupsById = new HashMap<>();
        if (!netByGroup.isEmpty()) {
            groupRepository.findAllById(netByGroup.keySet()).forEach(g -> groupsById.put(g.getId(), g));
        }
        List<GroupBalanceSummaryDto> groupSummaries = netByGroup.entrySet().stream()
                .filter(e -> e.getValue() != 0L)
                .map(e -> new GroupBalanceSummaryDto(
                        e.getKey(),
                        groupsById.containsKey(e.getKey()) ? groupsById.get(e.getKey()).getName() : "Group",
                        e.getValue()))
                .toList();

        return new SplitBalancesSummaryResponse(
                youOwe,
                owedToYou,
                owedToYou - youOwe,
                totalPendingIncoming,
                totalPendingOutgoing,
                now,
                people,
                groupSummaries
        );
    }

    @Transactional(readOnly = true)
    public PersonBalanceDto getPersonBalance(UUID userId, UUID participantId) {
        PairBalanceState state = computePairState(userId, participantId);
        Map<UUID, SplitParticipantResolver.ParticipantInfo> infoMap = participantResolver.resolveAll(List.of(participantId));
        SplitParticipantResolver.ParticipantInfo info = infoMap.getOrDefault(
                participantId, new SplitParticipantResolver.ParticipantInfo(participantId, "User", false));
        return new PersonBalanceDto(
                participantId,
                info.displayName(),
                info.isGuest(),
                state.netAminusB(),
                state.pendingBtoA(),
                state.pendingAtoB()
        );
    }

    @Transactional(readOnly = true)
    public GroupBalanceSummaryDto getGroupBalance(UUID userId, UUID groupId) {
        SplitGroup group = groupRepository.findById(groupId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));
        if (!groupMemberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(groupId, userId)) {
            throw new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED);
        }
        long net = 0L;
        List<SplitExpense> expenses = expenseRepository.findByGroupIdAndStatusOrderByExpenseDateDescCreatedAtDesc(
                groupId, SplitExpenseStatus.ACTIVE);
        if (!expenses.isEmpty()) {
            List<UUID> ids = expenses.stream().map(SplitExpense::getId).toList();
            Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
            for (SplitShare s : shareRepository.findBySplitExpenseIdIn(ids)) {
                sharesByExpense.computeIfAbsent(s.getSplitExpenseId(), k -> new ArrayList<>()).add(s);
            }
            for (SplitExpense e : expenses) {
                if (e.getPayerParticipantId().equals(userId)) {
                    net += e.getTotalMinor();
                }
                for (SplitShare s : sharesByExpense.getOrDefault(e.getId(), List.of())) {
                    if (s.getParticipantId().equals(userId)) {
                        net -= s.getShareMinor();
                    }
                }
            }
        }
        for (SplitPayment p : paymentRepository.findByGroupIdOrderByCreatedAtDesc(groupId)) {
            if (p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN) {
                if (p.getPayerParticipantId().equals(userId)) net += p.getAmountMinor();
                if (p.getPayeeParticipantId().equals(userId)) net -= p.getAmountMinor();
            }
        }
        return new GroupBalanceSummaryDto(groupId, group.getName(), net);
    }

    /**
     * Computes authoritative pair balance state between participant A and participant B.
     * netAminusB > 0 means B owes A; netAminusB < 0 means A owes B.
     */
    @Transactional(readOnly = true)
    public PairBalanceState computePairState(UUID a, UUID b) {
        Instant now = Instant.now(clock);
        long net = 0L;
        List<SplitExpense> expenses = expenseRepository.findActiveBetween(a, b);
        if (!expenses.isEmpty()) {
            List<UUID> ids = expenses.stream().map(SplitExpense::getId).toList();
            Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
            for (SplitShare s : shareRepository.findBySplitExpenseIdIn(ids)) {
                sharesByExpense.computeIfAbsent(s.getSplitExpenseId(), k -> new ArrayList<>()).add(s);
            }
            for (SplitExpense e : expenses) {
                for (SplitShare s : sharesByExpense.getOrDefault(e.getId(), List.of())) {
                    if (e.getPayerParticipantId().equals(a) && s.getParticipantId().equals(b)) {
                        net += s.getShareMinor();
                    } else if (e.getPayerParticipantId().equals(b) && s.getParticipantId().equals(a)) {
                        net -= s.getShareMinor();
                    }
                }
            }
        }

        long pendingAtoB = 0L;
        long pendingBtoA = 0L;
        for (SplitPayment p : paymentRepository.findBetween(a, b)) {
            if (p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN) {
                if (p.getPayerParticipantId().equals(a) && p.getPayeeParticipantId().equals(b)) {
                    net += p.getAmountMinor();
                } else if (p.getPayerParticipantId().equals(b) && p.getPayeeParticipantId().equals(a)) {
                    net -= p.getAmountMinor();
                }
            } else if (p.getStatus() == SplitPaymentStatus.PENDING && (p.getExpiresAt() == null || p.getExpiresAt().isAfter(now))) {
                if (p.getPayerParticipantId().equals(a) && p.getPayeeParticipantId().equals(b)) {
                    pendingAtoB += p.getAmountMinor();
                } else if (p.getPayerParticipantId().equals(b) && p.getPayeeParticipantId().equals(a)) {
                    pendingBtoA += p.getAmountMinor();
                }
            }
        }

        return new PairBalanceState(net, pendingAtoB, pendingBtoA);
    }

    @Transactional(readOnly = true)
    public boolean hasSharedHistory(UUID a, UUID b) {
        return !expenseRepository.findActiveBetween(a, b).isEmpty()
                || !paymentRepository.findBetween(a, b).isEmpty();
    }

    public record PairBalanceState(long netAminusB, long pendingAtoB, long pendingBtoA) {
        public boolean hasAnyObligationOrPending() {
            return netAminusB != 0L || pendingAtoB > 0L || pendingBtoA > 0L;
        }
    }
}
