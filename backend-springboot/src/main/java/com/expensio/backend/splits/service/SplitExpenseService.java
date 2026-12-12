package com.expensio.backend.splits.service;

import com.expensio.backend.budgets.policy.BudgetPace;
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

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class SplitExpenseService {

    private final SplitExpenseRepository expenseRepository;
    private final SplitShareRepository shareRepository;
    private final SplitGroupRepository groupRepository;
    private final SplitGroupMemberRepository groupMemberRepository;
    private final SplitPaymentRepository paymentRepository;
    private final SplitIdempotencyKeyRepository idempotencyKeyRepository;
    private final SplitAuditLogRepository auditLogRepository;
    private final SplitOutboxEventRepository outboxEventRepository;
    private final SplitParticipantResolver participantResolver;
    private final SplitsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public SplitExpenseService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository groupMemberRepository,
            SplitPaymentRepository paymentRepository,
            SplitIdempotencyKeyRepository idempotencyKeyRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitOutboxEventRepository outboxEventRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(expenseRepository, shareRepository, groupRepository, groupMemberRepository, paymentRepository,
                idempotencyKeyRepository, auditLogRepository, outboxEventRepository, participantResolver,
                properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public SplitExpenseService(
            SplitExpenseRepository expenseRepository,
            SplitShareRepository shareRepository,
            SplitGroupRepository groupRepository,
            SplitGroupMemberRepository groupMemberRepository,
            SplitPaymentRepository paymentRepository,
            SplitIdempotencyKeyRepository idempotencyKeyRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitOutboxEventRepository outboxEventRepository,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.expenseRepository = expenseRepository;
        this.shareRepository = shareRepository;
        this.groupRepository = groupRepository;
        this.groupMemberRepository = groupMemberRepository;
        this.paymentRepository = paymentRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.auditLogRepository = auditLogRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.participantResolver = participantResolver;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public SplitExpenseDto createExpense(UUID userId, CreateSplitExpenseRequest request, String idempotencyKey) {
        return createExpense(userId, request, idempotencyKey, BudgetPace.USER_ZONE);
    }

    @Transactional
    public SplitExpenseDto createExpense(UUID userId, CreateSplitExpenseRequest request, String idempotencyKey, ZoneId userZone) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        String trimmedTitle = request.title().trim();
        if (trimmedTitle.isEmpty()) {
            throw new SplitApiException(SplitErrorCode.VALIDATION_ERROR, "title is required");
        }
        long totalMinor = validateTotal(request.totalMinor());
        LocalDate expenseDate = request.expenseDate() != null ? request.expenseDate() : BudgetPace.today(clock, userZone);

        if (request.groupId() != null) {
            groupRepository.findById(request.groupId())
                    .filter(g -> g.getArchivedAt() == null)
                    .orElseThrow(() -> new SplitApiException(SplitErrorCode.GROUP_NOT_FOUND));
            if (!groupMemberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(request.groupId(), userId)) {
                throw new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED);
            }
        }

        UUID payerId = request.payerParticipantId() != null ? request.payerParticipantId() : userId;
        participantResolver.assertEligibleForUserOrGroup(userId, payerId, request.groupId());

        List<ComputedShare> computedShares = computeShares(userId, request.groupId(), totalMinor, request.splitMethod(), request.shares());

        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(request.groupId() + "|" + payerId + "|" + trimmedTitle + "|" + totalMinor + "|" + request.splitMethod() + "|" + expenseDate + "|" + computedShares)
                : null;

        if (normalizedKey != null) {
            Optional<SplitIdempotencyKey> existing = idempotencyKeyRepository.findByUserIdAndOperationAndIdempotencyKey(
                    userId, "CREATE_EXPENSE", normalizedKey);
            if (existing.isPresent() && existing.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existing.get().getRequestHash().equals(requestHash)) {
                    throw new SplitApiException(SplitErrorCode.IDEMPOTENCY_CONFLICT);
                }
                SplitExpense existingExpense = expenseRepository.findById(existing.get().getResourceId())
                        .orElseThrow(() -> new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_FOUND));
                return toDto(existingExpense, shareRepository.findBySplitExpenseId(existingExpense.getId()));
            }
        }

        SplitExpense expense = new SplitExpense(
                request.groupId(),
                userId,
                payerId,
                trimmedTitle,
                totalMinor,
                properties.getDefaultCurrency(),
                request.splitMethod(),
                expenseDate,
                request.category(),
                request.note(),
                request.receiptRef()
        );
        expense.setLinkedExpenseId(request.linkedExpenseId());
        expense.setReplacesExpenseId(request.replacesExpenseId());
        SplitExpense saved = expenseRepository.saveAndFlush(expense);

        List<SplitShare> savedShares = new ArrayList<>(computedShares.size());
        for (ComputedShare cs : computedShares) {
            SplitShare share = new SplitShare(saved.getId(), cs.participantId(), cs.shareMinor(), cs.percentageBps(), cs.weight());
            if (cs.participantId().equals(userId)) {
                share.setReviewStatus(ShareReviewStatus.ACKNOWLEDGED);
            }
            savedShares.add(shareRepository.save(share));
        }

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new SplitIdempotencyKey(
                    normalizedKey,
                    userId,
                    "CREATE_EXPENSE",
                    requestHash,
                    saved.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        auditLogRepository.save(new SplitAuditLog(
                "SPLIT_EXPENSE",
                saved.getId(),
                userId,
                "SPLIT_EXPENSE_CREATED",
                "{\"totalMinor\":" + totalMinor + ",\"method\":\"" + request.splitMethod() + "\"}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "SPLIT_EXPENSE",
                saved.getId(),
                "SPLIT_EXPENSE_CREATED",
                "{\"expenseId\":\"" + saved.getId() + "\",\"totalMinor\":" + totalMinor + "}"
        ));

        return toDto(saved, savedShares);
    }

    @Transactional(readOnly = true)
    public List<SplitExpenseDto> listExpenses(UUID userId, UUID groupId) {
        List<SplitExpense> expenses;
        if (groupId != null) {
            if (!groupMemberRepository.existsByGroupIdAndParticipantIdAndLeftAtIsNull(groupId, userId)) {
                throw new SplitApiException(SplitErrorCode.GROUP_ACCESS_DENIED);
            }
            expenses = expenseRepository.findByGroupIdAndStatusOrderByExpenseDateDescCreatedAtDesc(
                    groupId, SplitExpenseStatus.ACTIVE);
        } else {
            expenses = expenseRepository.findInvolvingParticipant(userId, SplitExpenseStatus.ACTIVE);
        }
        return toDtos(expenses);
    }

    @Transactional(readOnly = true)
    public SplitExpenseDto getExpense(UUID userId, UUID expenseId) {
        SplitExpense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_FOUND));
        List<SplitShare> shares = shareRepository.findBySplitExpenseId(expenseId);
        boolean involved = expense.getCreatorUserId().equals(userId)
                || expense.getPayerParticipantId().equals(userId)
                || shares.stream().anyMatch(s -> s.getParticipantId().equals(userId));
        if (!involved) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_ACCESS_DENIED);
        }
        return toDto(expense, shares);
    }

    @Transactional
    public SplitExpenseDto updateExpense(UUID userId, UUID expenseId, UpdateSplitExpenseRequest request) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        SplitExpense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_FOUND));
        if (!expense.getCreatorUserId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_OWNER);
        }
        if (expense.getStatus() == SplitExpenseStatus.VOIDED) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_VOIDED);
        }
        if (request.version() != null && !request.version().equals(expense.getVersion())) {
            throw new SplitApiException(SplitErrorCode.VERSION_CONFLICT);
        }

        List<SplitShare> existingShares = shareRepository.findBySplitExpenseId(expenseId);
        if (hasConfirmedPaymentsBetweenParties(expense, existingShares)) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_LOCKED_BY_PAYMENTS);
        }

        long totalMinor = validateTotal(request.totalMinor());
        UUID payerId = request.payerParticipantId() != null ? request.payerParticipantId() : expense.getPayerParticipantId();
        participantResolver.assertEligibleForUserOrGroup(userId, payerId, expense.getGroupId());
        List<ComputedShare> computedShares = computeShares(userId, expense.getGroupId(), totalMinor, request.splitMethod(), request.shares());

        expense.setPayerParticipantId(payerId);
        expense.setTitle(request.title().trim());
        expense.setTotalMinor(totalMinor);
        expense.setSplitMethod(request.splitMethod());
        expense.setExpenseDate(request.expenseDate());
        expense.setCategory(request.category());
        expense.setNote(request.note());
        expense.setReceiptRef(request.receiptRef());
        if (expense.getVersion() != null) {
            expense.setVersion(expense.getVersion() + 1L);
        }
        SplitExpense saved = expenseRepository.saveAndFlush(expense);

        shareRepository.deleteBySplitExpenseId(expenseId);
        List<SplitShare> savedShares = new ArrayList<>(computedShares.size());
        for (ComputedShare cs : computedShares) {
            SplitShare share = new SplitShare(saved.getId(), cs.participantId(), cs.shareMinor(), cs.percentageBps(), cs.weight());
            savedShares.add(shareRepository.save(share));
        }

        auditLogRepository.save(new SplitAuditLog(
                "SPLIT_EXPENSE",
                saved.getId(),
                userId,
                "SPLIT_EXPENSE_UPDATED",
                "{\"totalMinor\":" + totalMinor + "}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "SPLIT_EXPENSE",
                saved.getId(),
                "SPLIT_EXPENSE_UPDATED",
                "{\"expenseId\":\"" + saved.getId() + "\",\"totalMinor\":" + totalMinor + "}"
        ));

        return toDto(saved, savedShares);
    }

    @Transactional
    public SplitExpenseDto voidExpense(UUID userId, UUID expenseId, VoidSplitExpenseRequest request) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        SplitExpense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_FOUND));
        if (!expense.getCreatorUserId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_OWNER);
        }
        if (expense.getStatus() == SplitExpenseStatus.VOIDED) {
            return toDto(expense, shareRepository.findBySplitExpenseId(expenseId));
        }

        expense.setStatus(SplitExpenseStatus.VOIDED);
        SplitExpense saved = expenseRepository.saveAndFlush(expense);

        auditLogRepository.save(new SplitAuditLog(
                "SPLIT_EXPENSE",
                saved.getId(),
                userId,
                "SPLIT_EXPENSE_VOIDED",
                "{\"reason\":\"" + (request != null && request.reason() != null ? request.reason() : "") + "\"}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "SPLIT_EXPENSE",
                saved.getId(),
                "SPLIT_EXPENSE_VOIDED",
                "{\"expenseId\":\"" + saved.getId() + "\"}"
        ));

        return toDto(saved, shareRepository.findBySplitExpenseId(expenseId));
    }

    @Transactional
    public SplitExpenseDto reviewShare(UUID userId, UUID expenseId, ReviewSplitShareRequest request) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        SplitExpense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_NOT_FOUND));
        if (expense.getStatus() == SplitExpenseStatus.VOIDED) {
            throw new SplitApiException(SplitErrorCode.SPLIT_EXPENSE_VOIDED);
        }

        SplitShare share = shareRepository.findBySplitExpenseIdAndParticipantId(expenseId, userId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.SHARE_NOT_FOUND));

        share.setReviewStatus(request.status());
        share.setFlagReason(request.status() == ShareReviewStatus.FLAGGED ? request.flagReason() : null);
        shareRepository.save(share);

        auditLogRepository.save(new SplitAuditLog(
                "SPLIT_EXPENSE",
                expenseId,
                userId,
                "SHARE_" + request.status().name(),
                null,
                MDC.get("requestId")
        ));

        return toDto(expense, shareRepository.findBySplitExpenseId(expenseId));
    }

    private boolean hasConfirmedPaymentsBetweenParties(SplitExpense expense, List<SplitShare> shares) {
        UUID payerId = expense.getPayerParticipantId();
        for (SplitShare s : shares) {
            if (!s.getParticipantId().equals(payerId)) {
                boolean hasConfirmed = paymentRepository.findBetween(payerId, s.getParticipantId()).stream()
                        .anyMatch(p -> p.getStatus() == SplitPaymentStatus.CONFIRMED || p.getStatus() == SplitPaymentStatus.FORGIVEN);
                if (hasConfirmed) {
                    return true;
                }
            }
        }
        return false;
    }

    private long validateTotal(Long totalMinor) {
        if (totalMinor == null || totalMinor < properties.getMinAmountMinor() || totalMinor > properties.getMaxAmountMinor()) {
            throw new SplitApiException(SplitErrorCode.VALIDATION_ERROR, "totalMinor out of allowed bounds");
        }
        return totalMinor;
    }

    private List<ComputedShare> computeShares(
            UUID actorUserId,
            UUID groupId,
            long totalMinor,
            SplitMethod method,
            List<SplitShareInput> inputs) {
        Set<UUID> seen = new LinkedHashSet<>();
        for (SplitShareInput input : inputs) {
            if (!seen.add(input.participantId())) {
                throw new SplitApiException(SplitErrorCode.DUPLICATE_SPLIT_PARTICIPANT);
            }
            participantResolver.assertEligibleForUserOrGroup(actorUserId, input.participantId(), groupId);
        }

        int n = inputs.size();
        List<ComputedShare> result = new ArrayList<>(n);

        switch (method) {
            case EQUAL -> {
                long base = totalMinor / n;
                long rem = totalMinor % n;
                for (int i = 0; i < n; i++) {
                    result.add(new ComputedShare(inputs.get(i).participantId(), base + (i < rem ? 1L : 0L), null, null));
                }
            }
            case EXACT_AMOUNT -> {
                long sum = 0L;
                for (SplitShareInput input : inputs) {
                    if (input.shareMinor() == null || input.shareMinor() < 0L) {
                        throw new SplitApiException(SplitErrorCode.INVALID_SHARE_ALLOCATION);
                    }
                    sum += input.shareMinor();
                    result.add(new ComputedShare(input.participantId(), input.shareMinor(), null, null));
                }
                if (sum != totalMinor) {
                    throw new SplitApiException(
                            SplitErrorCode.INVALID_SHARE_ALLOCATION,
                            "Exact shares sum (" + sum + ") does not match total (" + totalMinor + ")");
                }
            }
            case PERCENTAGE -> {
                int totalBps = 0;
                for (SplitShareInput input : inputs) {
                    if (input.percentageBps() == null || input.percentageBps() < 0) {
                        throw new SplitApiException(SplitErrorCode.INVALID_SHARE_ALLOCATION);
                    }
                    totalBps += input.percentageBps();
                }
                if (totalBps != 10_000) {
                    throw new SplitApiException(
                            SplitErrorCode.INVALID_SHARE_ALLOCATION,
                            "Percentages in basis points must sum to 10000 (100%)");
                }
                long allocated = 0L;
                long[] baseShares = new long[n];
                for (int i = 0; i < n; i++) {
                    baseShares[i] = (totalMinor * inputs.get(i).percentageBps()) / 10_000L;
                    allocated += baseShares[i];
                }
                long rem = totalMinor - allocated;
                for (int i = 0; i < n; i++) {
                    long finalShare = baseShares[i] + (i < rem ? 1L : 0L);
                    result.add(new ComputedShare(inputs.get(i).participantId(), finalShare, inputs.get(i).percentageBps(), null));
                }
            }
            case SHARES -> {
                long totalWeight = 0L;
                for (SplitShareInput input : inputs) {
                    if (input.weight() == null || input.weight() <= 0) {
                        throw new SplitApiException(SplitErrorCode.INVALID_SHARE_ALLOCATION, "All weights must be positive");
                    }
                    totalWeight += input.weight();
                }
                long allocated = 0L;
                long[] baseShares = new long[n];
                for (int i = 0; i < n; i++) {
                    baseShares[i] = (totalMinor * inputs.get(i).weight()) / totalWeight;
                    allocated += baseShares[i];
                }
                long rem = totalMinor - allocated;
                for (int i = 0; i < n; i++) {
                    long finalShare = baseShares[i] + (i < rem ? 1L : 0L);
                    result.add(new ComputedShare(inputs.get(i).participantId(), finalShare, null, inputs.get(i).weight()));
                }
            }
        }
        return result;
    }

    private List<SplitExpenseDto> toDtos(List<SplitExpense> expenses) {
        if (expenses.isEmpty()) return List.of();
        List<UUID> ids = expenses.stream().map(SplitExpense::getId).toList();
        Map<UUID, List<SplitShare>> sharesByExpense = new HashMap<>();
        for (SplitShare s : shareRepository.findBySplitExpenseIdIn(ids)) {
            sharesByExpense.computeIfAbsent(s.getSplitExpenseId(), k -> new ArrayList<>()).add(s);
        }
        return expenses.stream()
                .map(e -> toDto(e, sharesByExpense.getOrDefault(e.getId(), List.of())))
                .toList();
    }

    private SplitExpenseDto toDto(SplitExpense expense, List<SplitShare> shares) {
        Set<UUID> participantIds = new HashSet<>();
        participantIds.add(expense.getPayerParticipantId());
        shares.forEach(s -> participantIds.add(s.getParticipantId()));
        Map<UUID, SplitParticipantResolver.ParticipantInfo> infoMap = participantResolver.resolveAll(participantIds);

        String payerName = infoMap.getOrDefault(
                expense.getPayerParticipantId(),
                new SplitParticipantResolver.ParticipantInfo(expense.getPayerParticipantId(), "User", false)).displayName();

        List<SplitShareDto> shareDtos = shares.stream()
                .map(s -> {
                    SplitParticipantResolver.ParticipantInfo info = infoMap.getOrDefault(
                            s.getParticipantId(),
                            new SplitParticipantResolver.ParticipantInfo(s.getParticipantId(), "User", false));
                    return new SplitShareDto(
                            s.getParticipantId(),
                            info.displayName(),
                            info.isGuest(),
                            s.getShareMinor(),
                            s.getPercentageBps(),
                            s.getWeight(),
                            s.getReviewStatus(),
                            s.getFlagReason());
                })
                .toList();

        return new SplitExpenseDto(
                expense.getId(),
                expense.getGroupId(),
                expense.getCreatorUserId(),
                expense.getPayerParticipantId(),
                payerName,
                expense.getTitle(),
                expense.getTotalMinor(),
                expense.getCurrency(),
                expense.getSplitMethod(),
                expense.getExpenseDate(),
                expense.getCategory(),
                expense.getNote(),
                expense.getReceiptRef(),
                expense.getStatus(),
                expense.getReplacesExpenseId(),
                expense.getVersion(),
                shareDtos,
                expense.getCreatedAt(),
                expense.getUpdatedAt()
        );
    }

    private String sha256(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            return HexFormat.of().formatHex(digest.digest(input.getBytes(StandardCharsets.UTF_8)));
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    private record ComputedShare(UUID participantId, long shareMinor, Integer percentageBps, Integer weight) {
    }
}
