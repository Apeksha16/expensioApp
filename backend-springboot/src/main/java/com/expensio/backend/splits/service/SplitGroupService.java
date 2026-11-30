package com.expensio.backend.splits.service;

import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.splits.config.SplitsProperties;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.exception.SplitApiException;
import com.expensio.backend.splits.exception.SplitErrorCode;
import com.expensio.backend.splits.repository.*;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.util.*;

@Service
public class SplitGroupService {

    private final SplitGroupRepository groupRepository;
    private final SplitGroupMemberRepository memberRepository;
    private final SplitExpenseRepository expenseRepository;
    private final SplitShareRepository shareRepository;
    private final SplitPaymentRepository paymentRepository;
    private final SplitAuditLogRepository auditLogRepository;
    private final SplitParticipantResolver participantResolver;
    private final SplitsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public SplitGroupService(
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository memberRepository,
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(groupRepository, memberRepository, expenseRepository, shareRepository, paymentRepository,
                auditLogRepository, participantResolver, properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public SplitGroupService(
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository memberRepository,
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.groupRepository = groupRepository;
        this.memberRepository = memberRepository;
        this.expenseRepository = expenseRepository;
        this.shareRepository = shareRepository;
        this.paymentRepository = paymentRepository;
        this.auditLogRepository = auditLogRepository;
        this.participantResolver = participantResolver;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public SplitGroupDto createGroup(UUID userId, CreateSplitGroupRequest request) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        String trimmedName = request.name().trim();
        if (trimmedName.isEmpty()) {
            throw new SplitApiException(SplitErrorCode.VALIDATION_ERROR, "name is required");
        }
        String description = request.description() != null ? request.description().trim() : null;

        Set<UUID> memberIds = new LinkedHashSet<>();
        memberIds.add(userId);
        if (request.memberParticipantIds() != null) {
            for (UUID memberId : request.memberParticipantIds()) {
                if (memberId == null) continue;
                participantResolver.assertEligibleForUserOrGroup(userId, memberId, null);
                memberIds.add(memberId);
            }
        }

        SplitGroup saved = groupRepository.saveAndFlush(new SplitGroup(trimmedName, description, userId));
        List<SplitGroupMember> savedMembers = new ArrayList<>();
        for (UUID memberId : memberIds) {
            GroupMemberRole role = memberId.equals(userId) ? GroupMemberRole.ADMIN : GroupMemberRole.MEMBER;
            savedMembers.add(memberRepository.save(new SplitGroupMember(saved.getId(), memberId, role)));
        }

        auditLogRepository.save(new SplitAuditLog(
                "GROUP",
                saved.getId(),
                userId,
                "GROUP_CREATED",
                "{\"memberCount\":" + savedMembers.size() + "}",
                MDC.get("requestId")
        ));

        return toGroupDto(saved, savedMembers);
    }

    @Transactional(readOnly = true)
    public List<SplitGroupDto> listGroups(UUID userId) {
        List<SplitGroup> groups = groupRepository.findActiveByParticipantId(userId);
        return groups.stream()
                .map(g -> toGroupDto(g, memberRepository.findByGroupIdAndLeftAtIsNull(g.getId())))
                .toList();
    }

    @Transactional(readOnly = true)
    public SplitGroupDto getGroup(UUID userId, UUID groupId) {
        SplitGroup group = groupRepository.findById(groupId)
                .filter(g -> g.getArchivedAt() == null)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));
        if (!memberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(groupId, userId)) {
            throw new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED);
        }
        return toGroupDto(group, memberRepository.findByGroupIdAndLeftAtIsNull(groupId));
    }

    @Transactional
    public SplitGroupDto addMember(UUID userId, UUID groupId, UUID participantId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        SplitGroup group = groupRepository.findById(groupId)
                .filter(g -> g.getArchivedAt() == null)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));

        SplitGroupMember actorMember = memberRepository.findByGroupIdAndParticipantId(groupId, userId)
                .filter(SplitGroupMember::isActive)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED));
        if (actorMember.getRole() != GroupMemberRole.ADMIN) {
            throw new SplitApiException(SplitErrorCode.GROUP_ADMIN_REQUIRED);
        }

        participantResolver.assertEligibleForUserOrGroup(userId, participantId, null);

        Optional<SplitGroupMember> existing = memberRepository.findByGroupIdAndParticipantId(groupId, participantId);
        if (existing.isPresent()) {
            SplitGroupMember member = existing.get();
            if (!member.isActive()) {
                member.setLeftAt(null);
                memberRepository.save(member);
            }
        } else {
            memberRepository.save(new SplitGroupMember(groupId, participantId, GroupMemberRole.MEMBER));
        }

        auditLogRepository.save(new SplitAuditLog(
                "GROUP",
                groupId,
                userId,
                "GROUP_MEMBER_ADDED",
                "{\"participantId\":\"" + participantId + "\"}",
                MDC.get("requestId")
        ));

        return toGroupDto(group, memberRepository.findByGroupIdAndLeftAtIsNull(groupId));
    }

    @Transactional
    public void removeMember(UUID userId, UUID groupId, UUID participantId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        groupRepository.findById(groupId)
                .filter(g -> g.getArchivedAt() == null)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));

        SplitGroupMember actorMember = memberRepository.findByGroupIdAndParticipantId(groupId, userId)
                .filter(SplitGroupMember::isActive)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED));
        if (!userId.equals(participantId) && actorMember.getRole() != GroupMemberRole.ADMIN) {
            throw new SplitApiException(SplitErrorCode.GROUP_ADMIN_REQUIRED);
        }

        SplitGroupMember target = memberRepository.findByGroupIdAndParticipantId(groupId, participantId)
                .filter(SplitGroupMember::isActive)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED, "Target is not an active member"));

        target.setLeftAt(Instant.now(clock));
        memberRepository.save(target);

        auditLogRepository.save(new SplitAuditLog(
                "GROUP",
                groupId,
                userId,
                "GROUP_MEMBER_REMOVED",
                "{\"participantId\":\"" + participantId + "\"}",
                MDC.get("requestId")
        ));
    }

    @Transactional(readOnly = true)
    public GroupSimplifyResponse simplifyGroupDebts(UUID userId, UUID groupId) {
        groupRepository.findById(groupId)
                .filter(g -> g.getArchivedAt() == null)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));
        if (!memberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(groupId, userId)) {
            throw new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED);
        }

        List<SplitExpense> expenses = expenseRepository.findByGroupIdAndStatusOrderByExpenseDateDescCreatedAtDesc(
                groupId, SplitExpenseStatus.ACTIVE);
        Map<UUID, Long> netByParticipant = new HashMap<>();

        if (!expenses.isEmpty()) {
            List<UUID> expenseIds = expenses.stream().map(SplitExpense::getId).toList();
            Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
            for (SplitShare share : shareRepository.findBySplitExpenseIdIn(expenseIds)) {
                sharesByExpense.computeIfAbsent(share.getSplitExpenseId(), k -> new ArrayList<>()).add(share);
            }
            for (SplitExpense e : expenses) {
                netByParticipant.merge(e.getPayerParticipantId(), e.getTotalMinor(), Long::sum);
                for (SplitShare s : sharesByExpense.getOrDefault(e.getId(), List.of())) {
                    netByParticipant.merge(s.getParticipantId(), -s.getShareMinor(), Long::sum);
                }
            }
        }

        for (SplitPayment p : paymentRepository.findByGroupIdOrderByCreatedAtDesc(groupId)) {
            if (p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN) {
                netByParticipant.merge(p.getPayerParticipantId(), p.getAmountMinor(), Long::sum);
                netByParticipant.merge(p.getPayeeParticipantId(), -p.getAmountMinor(), Long::sum);
            }
        }

        List<NetEntry> debtors = new ArrayList<>();
        List<NetEntry> creditors = new ArrayList<>();
        for (Map.Entry<UUID, Long> entry : netByParticipant.entrySet()) {
            if (entry.getValue() < 0) {
                debtors.add(new NetEntry(entry.getKey(), -entry.getValue()));
            } else if (entry.getValue() > 0) {
                creditors.add(new NetEntry(entry.getKey(), entry.getValue()));
            }
        }

        debtors.sort(Comparator.comparing(NetEntry::participantId));
        creditors.sort(Comparator.comparing(NetEntry::participantId));

        Set<UUID> involved = new HashSet<>(netByParticipant.keySet());
        Map<UUID, SplitParticipantResolver.ParticipantInfo> names = participantResolver.resolveAll(involved);

        List<SimplifiedTransferDto> transfers = new ArrayList<>();
        int i = 0;
        int j = 0;
        while (i < debtors.size() && j < creditors.size()) {
            NetEntry debtor = debtors.get(i);
            NetEntry creditor = creditors.get(j);
            long amount = Math.min(debtor.amount, creditor.amount);
            if (amount > 0) {
                String fromName = names.getOrDefault(debtor.participantId, new SplitParticipantResolver.ParticipantInfo(debtor.participantId, "User", false)).displayName();
                String toName = names.getOrDefault(creditor.participantId, new SplitParticipantResolver.ParticipantInfo(creditor.participantId, "User", false)).displayName();
                transfers.add(new SimplifiedTransferDto(debtor.participantId, fromName, creditor.participantId, toName, amount));
            }
            debtor.amount -= amount;
            creditor.amount -= amount;
            if (debtor.amount == 0) i++;
            if (creditor.amount == 0) j++;
        }

        return new GroupSimplifyResponse(groupId, transfers, Instant.now(clock));
    }

    private SplitGroupDto toGroupDto(SplitGroup group, List<SplitGroupMember> members) {
        List<UUID> participantIds = members.stream().map(SplitGroupMember::getParticipantId).toList();
        Map<UUID, SplitParticipantResolver.ParticipantInfo> infoMap = participantResolver.resolveAll(participantIds);
        List<SplitGroupMemberDto> memberDtos = members.stream()
                .map(m -> {
                    SplitParticipantResolver.ParticipantInfo info = infoMap.getOrDefault(
                            m.getParticipantId(),
                            new SplitParticipantResolver.ParticipantInfo(m.getParticipantId(), "User", false));
                    return new SplitGroupMemberDto(m.getParticipantId(), info.displayName(), info.isGuest(), m.getRole(), m.getJoinedAt());
                })
                .toList();
        return new SplitGroupDto(group.getId(), group.getName(), group.getDescription(), group.getCreatedByUserId(), memberDtos, group.getCreatedAt());
    }

    private static final class NetEntry {
        final UUID participantId;
        long amount;

        NetEntry(UUID participantId, long amount) {
            this.participantId = participantId;
            this.amount = amount;
        }

        UUID participantId() {
            return participantId;
        }
    }
}
