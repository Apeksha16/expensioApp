package com.expensio.backend.splits.service;

import com.expensio.backend.splits.config.SplitsProperties;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.exception.SplitApiException;
import com.expensio.backend.splits.exception.SplitErrorCode;
import com.expensio.backend.splits.repository.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class SplitFriendService {

    private static final int DEFAULT_LIMIT = 20;
    private static final int MAX_LIMIT = 50;

    private final SplitExpenseRepository expenseRepository;
    private final SplitShareRepository shareRepository;
    private final SplitPaymentRepository paymentRepository;
    private final SplitGroupRepository groupRepository;
    private final SplitParticipantResolver participantResolver;
    private final SplitsProperties properties;
    private final Clock clock;

    public SplitFriendService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitGroupRepository groupRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties) {
        this(expenseRepository, shareRepository, paymentRepository, groupRepository,
                participantResolver, properties, Clock.systemUTC());
    }

    @Autowired
    public SplitFriendService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitPaymentRepository paymentRepository,
            SplitGroupRepository groupRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            Clock clock) {
        this.expenseRepository = expenseRepository;
        this.shareRepository = shareRepository;
        this.paymentRepository = paymentRepository;
        this.groupRepository = groupRepository;
        this.participantResolver = participantResolver;
        this.properties = properties;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional(readOnly = true)
    public FriendDetailResponse getFriendDetail(UUID userId, UUID friendId) {
        List<SplitExpense> expenses = expenseRepository.findActiveBetween(userId, friendId);
        List<SplitPayment> payments = paymentRepository.findBetween(userId, friendId);
        boolean hasSharedHistory = !expenses.isEmpty() || !payments.isEmpty();

        SplitParticipantResolver.FriendAccess access = participantResolver
                .resolveFriendAccess(userId, friendId, hasSharedHistory)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.FRIEND_NOT_FOUND));

        Map<UUID, List<SplitShare>> sharesByExpense = loadSharesByExpense(expenses);
        Instant now = Instant.now(clock);

        long totalNet = 0L;
        long directNet = 0L;
        long ungroupedSettlementDelta = 0L;
        long pendingIncoming = 0L;
        long pendingOutgoing = 0L;
        Map<UUID, Long> netByGroup = new HashMap<>();

        for (SplitExpense e : expenses) {
            long delta = pairExpenseDelta(userId, friendId, e, sharesByExpense.getOrDefault(e.getId(), List.of()));
            totalNet += delta;
            if (e.getGroupId() == null) {
                directNet += delta;
            } else {
                netByGroup.merge(e.getGroupId(), delta, Long::sum);
            }
        }

        for (SplitPayment p : payments) {
            if (p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN) {
                long delta = p.getPayerParticipantId().equals(userId) ? p.getAmountMinor() : -p.getAmountMinor();
                totalNet += delta;
                if (p.getGroupId() == null) {
                    ungroupedSettlementDelta += delta;
                } else {
                    netByGroup.merge(p.getGroupId(), delta, Long::sum);
                }
            } else if (p.getStatus() == SplitPaymentStatus.PENDING && (p.getExpiresAt() == null || p.getExpiresAt().isAfter(now))) {
                if (p.getPayerParticipantId().equals(userId)) {
                    pendingOutgoing += p.getAmountMinor();
                } else {
                    pendingIncoming += p.getAmountMinor();
                }
            }
        }

        // Attribute ungrouped friend-level settlements deterministically: direct splits first,
        // then shared groups ordered by groupId, reducing opposing balances toward zero while
        // preserving directNet + sum(groupBreakdowns) == totalNet.
        if (ungroupedSettlementDelta != 0L) {
            if (Long.signum(directNet) != 0 && Long.signum(directNet) == -Long.signum(ungroupedSettlementDelta)) {
                long absorb = Math.min(Math.abs(directNet), Math.abs(ungroupedSettlementDelta));
                long step = Long.signum(ungroupedSettlementDelta) * absorb;
                directNet += step;
                ungroupedSettlementDelta -= step;
            }
            if (ungroupedSettlementDelta != 0L && !netByGroup.isEmpty()) {
                List<UUID> sortedGroupIds = netByGroup.keySet().stream().sorted().toList();
                for (UUID gid : sortedGroupIds) {
                    if (ungroupedSettlementDelta == 0L) {
                        break;
                    }
                    long gNet = netByGroup.getOrDefault(gid, 0L);
                    if (Long.signum(gNet) != 0 && Long.signum(gNet) == -Long.signum(ungroupedSettlementDelta)) {
                        long absorb = Math.min(Math.abs(gNet), Math.abs(ungroupedSettlementDelta));
                        long step = Long.signum(ungroupedSettlementDelta) * absorb;
                        netByGroup.put(gid, gNet + step);
                        ungroupedSettlementDelta -= step;
                    }
                }
            }
            directNet += ungroupedSettlementDelta;
        }

        Map<UUID, SplitGroup> groupsById = loadGroupsById(netByGroup.keySet());
        List<FriendGroupBalanceDto> groupBreakdowns = netByGroup.entrySet().stream()
                .map(entry -> {
                    SplitGroup g = groupsById.get(entry.getKey());
                    String name = g != null ? g.getName() : "Group";
                    long gNet = entry.getValue();
                    return new FriendGroupBalanceDto(
                            entry.getKey(),
                            name,
                            gNet,
                            FriendBalanceDirection.fromNetMinor(gNet)
                    );
                })
                .sorted(Comparator.comparing(FriendGroupBalanceDto::groupName))
                .toList();

        return new FriendDetailResponse(
                access.participantId(),
                access.displayName(),
                access.username(),
                access.avatarId(),
                access.isGuest(),
                access.relationshipStatus(),
                access.canSettle(),
                totalNet,
                FriendBalanceDirection.fromNetMinor(totalNet),
                properties.getDefaultCurrency(),
                directNet,
                pendingIncoming,
                pendingOutgoing,
                groupBreakdowns
        );
    }

    @Transactional(readOnly = true)
    public FriendHistoryPageDto getFriendHistory(UUID userId, UUID friendId, String cursor, Integer limitParam) {
        List<SplitExpense> expenses = expenseRepository.findActiveBetween(userId, friendId);
        List<SplitPayment> payments = paymentRepository.findBetween(userId, friendId);
        boolean hasSharedHistory = !expenses.isEmpty() || !payments.isEmpty();

        SplitParticipantResolver.FriendAccess access = participantResolver
                .resolveFriendAccess(userId, friendId, hasSharedHistory)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.FRIEND_NOT_FOUND));

        int limit = resolveLimit(limitParam);
        HistoryCursor decodedCursor = cursor != null && !cursor.isBlank() ? decodeCursor(cursor.trim()) : null;

        Map<UUID, List<SplitShare>> sharesByExpense = loadSharesByExpense(expenses);
        Set<UUID> groupIds = new HashSet<>();
        expenses.forEach(e -> { if (e.getGroupId() != null) groupIds.add(e.getGroupId()); });
        payments.forEach(p -> { if (p.getGroupId() != null) groupIds.add(p.getGroupId()); });
        Map<UUID, SplitGroup> groupsById = loadGroupsById(groupIds);

        Map<UUID, SplitParticipantResolver.ParticipantInfo> names = participantResolver.resolveAll(List.of(userId, friendId));
        String userName = names.getOrDefault(userId, new SplitParticipantResolver.ParticipantInfo(userId, "You", false)).displayName();
        String friendName = access.displayName();
        Instant now = Instant.now(clock);

        List<FriendHistoryItemDto> allItems = new ArrayList<>(expenses.size() + payments.size());

        for (SplitExpense e : expenses) {
            List<SplitShare> shares = sharesByExpense.getOrDefault(e.getId(), List.of());
            long yourShare = shareFor(shares, userId);
            long friendShare = shareFor(shares, friendId);
            long netImpact = pairExpenseDelta(userId, friendId, e, shares);
            String payerName = e.getPayerParticipantId().equals(userId) ? userName : friendName;
            String groupName = e.getGroupId() != null && groupsById.containsKey(e.getGroupId())
                    ? groupsById.get(e.getGroupId()).getName()
                    : null;

            allItems.add(new FriendHistoryItemDto(
                    e.getId(),
                    FriendHistoryItemType.EXPENSE,
                    e.getTitle(),
                    e.getTotalMinor(),
                    e.getCurrency(),
                    yourShare,
                    friendShare,
                    netImpact,
                    e.getPayerParticipantId(),
                    payerName,
                    e.getGroupId(),
                    groupName,
                    e.getCategory(),
                    null,
                    null,
                    e.getNote(),
                    e.getExpenseDate(),
                    e.getCreatedAt(),
                    false
            ));
        }

        for (SplitPayment p : payments) {
            if (p.getStatus() != SplitPaymentStatus.CONFIRMED
                    && p.getStatus() != SplitPaymentStatus.FORGIVEN
                    && p.getStatus() != SplitPaymentStatus.REVERSED) {
                continue;
            }
            boolean userPaid = p.getPayerParticipantId().equals(userId);
            String payerName = userPaid ? userName : friendName;
            String groupName = p.getGroupId() != null && groupsById.containsKey(p.getGroupId())
                    ? groupsById.get(p.getGroupId()).getName()
                    : null;
            long netImpact = userPaid ? p.getAmountMinor() : -p.getAmountMinor();
            String title = p.getStatus() == SplitPaymentStatus.FORGIVEN
                    ? "Debt forgiven"
                    : "Settlement · " + methodLabel(p.getMethod());
            boolean canUndo = p.getStatus() == SplitPaymentStatus.CONFIRMED
                    && p.getCreatedAt() != null
                    && ChronoUnit.MINUTES.between(p.getCreatedAt(), now) <= properties.getSettlementUndoWindowMinutes();

            allItems.add(new FriendHistoryItemDto(
                    p.getId(),
                    FriendHistoryItemType.SETTLEMENT,
                    title,
                    p.getAmountMinor(),
                    p.getCurrency(),
                    0L,
                    0L,
                    netImpact,
                    p.getPayerParticipantId(),
                    payerName,
                    p.getGroupId(),
                    groupName,
                    null,
                    p.getMethod(),
                    p.getStatus(),
                    p.getNote(),
                    p.getPaymentDate() != null
                            ? p.getPaymentDate()
                            : p.getCreatedAt().atZone(ZoneOffset.UTC).toLocalDate(),
                    p.getCreatedAt(),
                    canUndo
            ));
        }

        allItems.sort(Comparator
                .comparing(FriendHistoryItemDto::occurredAt, Comparator.reverseOrder())
                .thenComparing(FriendHistoryItemDto::id, Comparator.reverseOrder()));

        List<FriendHistoryItemDto> filtered = decodedCursor == null
                ? allItems
                : allItems.stream()
                        .filter(item -> isAfterCursor(item, decodedCursor))
                        .toList();

        boolean hasMore = filtered.size() > limit;
        List<FriendHistoryItemDto> page = hasMore ? filtered.subList(0, limit) : filtered;
        String nextCursor = hasMore && !page.isEmpty()
                ? encodeCursor(page.get(page.size() - 1))
                : null;

        return new FriendHistoryPageDto(page, nextCursor, hasMore);
    }

    private Map<UUID, List<SplitShare>> loadSharesByExpense(List<SplitExpense> expenses) {
        if (expenses.isEmpty()) {
            return Map.of();
        }
        List<UUID> ids = expenses.stream().map(SplitExpense::getId).toList();
        Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
        for (SplitShare s : shareRepository.findBySplitExpenseIdIn(ids)) {
            sharesByExpense.computeIfAbsent(s.getSplitExpenseId(), k -> new ArrayList<>()).add(s);
        }
        return sharesByExpense;
    }

    private Map<UUID, SplitGroup> loadGroupsById(Set<UUID> groupIds) {
        if (groupIds.isEmpty()) {
            return Map.of();
        }
        Map<UUID, SplitGroup> map = new HashMap<>();
        groupRepository.findAllById(groupIds).forEach(g -> map.put(g.getId(), g));
        return map;
    }

    private static long pairExpenseDelta(UUID userId, UUID friendId, SplitExpense expense, List<SplitShare> shares) {
        long delta = 0L;
        for (SplitShare s : shares) {
            if (expense.getPayerParticipantId().equals(userId) && s.getParticipantId().equals(friendId)) {
                delta += s.getShareMinor();
            } else if (expense.getPayerParticipantId().equals(friendId) && s.getParticipantId().equals(userId)) {
                delta -= s.getShareMinor();
            }
        }
        return delta;
    }

    private static long shareFor(List<SplitShare> shares, UUID participantId) {
        for (SplitShare s : shares) {
            if (s.getParticipantId().equals(participantId)) {
                return s.getShareMinor();
            }
        }
        return 0L;
    }

    private static String methodLabel(SplitPaymentMethod method) {
        if (method == null) {
            return "Other";
        }
        return switch (method) {
            case UPI -> "UPI";
            case CASH -> "Cash";
            case BANK_TRANSFER -> "Bank";
            case OTHER -> "Other";
        };
    }

    private static int resolveLimit(Integer limitParam) {
        if (limitParam == null) {
            return DEFAULT_LIMIT;
        }
        return Math.max(1, Math.min(limitParam, MAX_LIMIT));
    }

    private static boolean isAfterCursor(FriendHistoryItemDto item, HistoryCursor cursor) {
        int cmp = item.occurredAt().compareTo(cursor.occurredAt());
        if (cmp < 0) {
            return true;
        }
        return cmp == 0 && item.id().compareTo(cursor.id()) < 0;
    }

    private static String encodeCursor(FriendHistoryItemDto item) {
        String raw = item.occurredAt().toString() + "|" + item.id().toString();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private static HistoryCursor decodeCursor(String cursor) {
        try {
            String decoded = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            int idx = decoded.lastIndexOf('|');
            if (idx <= 0 || idx == decoded.length() - 1) {
                throw new SplitApiException(SplitErrorCode.INVALID_CURSOR);
            }
            Instant occurredAt = Instant.parse(decoded.substring(0, idx));
            UUID id = UUID.fromString(decoded.substring(idx + 1));
            return new HistoryCursor(occurredAt, id);
        } catch (SplitApiException ex) {
            throw ex;
        } catch (Exception ex) {
            throw new SplitApiException(SplitErrorCode.INVALID_CURSOR);
        }
    }

    private record HistoryCursor(Instant occurredAt, UUID id) {
    }
}
