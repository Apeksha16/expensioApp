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
import org.springframework.data.domain.PageRequest;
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
public class SplitPaymentService {

    private final SplitPaymentRepository paymentRepository;
    private final SplitIdempotencyKeyRepository idempotencyKeyRepository;
    private final SplitAuditLogRepository auditLogRepository;
    private final SplitOutboxEventRepository outboxEventRepository;
    private final SplitBalanceService balanceService;
    private final SplitParticipantResolver participantResolver;
    private final SplitsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public SplitPaymentService(
            SplitPaymentRepository paymentRepository,
            SplitIdempotencyKeyRepository idempotencyKeyRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitOutboxEventRepository outboxEventRepository,
            SplitBalanceService balanceService,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(paymentRepository, idempotencyKeyRepository, auditLogRepository, outboxEventRepository,
                balanceService, participantResolver, properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public SplitPaymentService(
            SplitPaymentRepository paymentRepository,
            SplitIdempotencyKeyRepository idempotencyKeyRepository,
            SplitAuditLogRepository auditLogRepository,
            SplitOutboxEventRepository outboxEventRepository,
            SplitBalanceService balanceService,
            SplitParticipantResolver participantResolver,
            SplitsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.paymentRepository = paymentRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.auditLogRepository = auditLogRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.balanceService = balanceService;
        this.participantResolver = participantResolver;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public SplitPaymentDto createPayment(UUID userId, CreateSplitPaymentRequest request, String idempotencyKey) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        if (userId.equals(request.counterpartyParticipantId())) {
            throw new SplitApiException(SplitErrorCode.VALIDATION_ERROR, "Cannot record payment to yourself");
        }
        participantResolver.assertEligibleForUserOrGroup(userId, request.counterpartyParticipantId(), request.groupId());

        UUID payerId = request.recordedByCreditor() ? request.counterpartyParticipantId() : userId;
        UUID payeeId = request.recordedByCreditor() ? userId : request.counterpartyParticipantId();

        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(payerId + "|" + payeeId + "|" + request.amountMinor() + "|" + request.method() + "|" + request.groupId() + "|" + request.recordedByCreditor())
                : null;

        if (normalizedKey != null) {
            Optional<SplitIdempotencyKey> existing = idempotencyKeyRepository.findByUserIdAndOperationAndIdempotencyKey(
                    userId, "CREATE_PAYMENT", normalizedKey);
            if (existing.isPresent() && existing.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existing.get().getRequestHash().equals(requestHash)) {
                    throw new SplitApiException(SplitErrorCode.IDEMPOTENCY_CONFLICT);
                }
                SplitPayment p = paymentRepository.findById(existing.get().getResourceId())
                        .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
                return toDto(p);
            }
        }

        // Check eligible remaining debt (payer owes payee -> net(payee, payer) > 0)
        SplitBalanceService.PairBalanceState state = balanceService.computePairState(payeeId, payerId);
        long totalOwed = state.netAminusB();
        long reservedPending = state.pendingBtoA();
        long eligibleRemaining = totalOwed - reservedPending;
        if (request.amountMinor() > eligibleRemaining) {
            throw new SplitApiException(
                    SplitErrorCode.PAYMENT_EXCEEDS_DEBT,
                    "Payment amount (" + request.amountMinor() + ") exceeds eligible remaining debt (" + Math.max(0L, eligibleRemaining) + ")");
        }

        boolean guestCounterparty = participantResolver.isGuest(request.counterpartyParticipantId());
        SplitPaymentStatus initialStatus;
        boolean guestUnverified = false;
        Instant expiresAt = null;
        if (request.recordedByCreditor()) {
            initialStatus = SplitPaymentStatus.CONFIRMED;
            guestUnverified = guestCounterparty;
        } else {
            initialStatus = SplitPaymentStatus.PENDING;
            expiresAt = Instant.now(clock).plus(properties.getPaymentRequestExpiryHours(), ChronoUnit.HOURS);
        }

        SplitPayment saved = paymentRepository.saveAndFlush(new SplitPayment(
                request.groupId(),
                payerId,
                payeeId,
                request.amountMinor(),
                properties.getDefaultCurrency(),
                request.method(),
                initialStatus,
                request.recordedByCreditor(),
                guestUnverified,
                null,
                request.proofRef(),
                request.note(),
                expiresAt
        ));

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new SplitIdempotencyKey(
                    normalizedKey,
                    userId,
                    "CREATE_PAYMENT",
                    requestHash,
                    saved.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        auditLogRepository.save(new SplitAuditLog(
                "PAYMENT",
                saved.getId(),
                userId,
                "PAYMENT_" + initialStatus.name(),
                "{\"amountMinor\":" + request.amountMinor() + "}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "PAYMENT",
                saved.getId(),
                "PAYMENT_" + initialStatus.name(),
                "{\"paymentId\":\"" + saved.getId() + "\",\"amountMinor\":" + request.amountMinor() + "}"
        ));

        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto confirmPayment(UUID userId, UUID paymentId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        SplitPayment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
        if (!payment.getPayeeParticipantId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_ACCESS_DENIED);
        }
        if (payment.getStatus() != SplitPaymentStatus.PENDING) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE);
        }
        if (payment.getExpiresAt() != null && !payment.getExpiresAt().isAfter(Instant.now(clock))) {
            payment.setStatus(SplitPaymentStatus.EXPIRED);
            paymentRepository.save(payment);
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE, "Payment request has expired");
        }
        payment.setStatus(SplitPaymentStatus.CONFIRMED);
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        auditLogRepository.save(new SplitAuditLog("PAYMENT", saved.getId(), userId, "PAYMENT_CONFIRMED", null, MDC.get("requestId")));
        outboxEventRepository.save(new SplitOutboxEvent("PAYMENT", saved.getId(), "PAYMENT_CONFIRMED", "{\"paymentId\":\"" + saved.getId() + "\"}"));
        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto disputePayment(UUID userId, UUID paymentId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        SplitPayment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
        if (!payment.getPayeeParticipantId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_ACCESS_DENIED);
        }
        if (payment.getStatus() != SplitPaymentStatus.PENDING) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE);
        }
        payment.setStatus(SplitPaymentStatus.DISPUTED);
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        auditLogRepository.save(new SplitAuditLog("PAYMENT", saved.getId(), userId, "PAYMENT_DISPUTED", null, MDC.get("requestId")));
        outboxEventRepository.save(new SplitOutboxEvent("PAYMENT", saved.getId(), "PAYMENT_DISPUTED", "{\"paymentId\":\"" + saved.getId() + "\"}"));
        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto cancelPayment(UUID userId, UUID paymentId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        SplitPayment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
        if (!payment.getPayerParticipantId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_ACCESS_DENIED);
        }
        if (payment.getStatus() != SplitPaymentStatus.PENDING) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE);
        }
        payment.setStatus(SplitPaymentStatus.CANCELLED);
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        auditLogRepository.save(new SplitAuditLog("PAYMENT", saved.getId(), userId, "PAYMENT_CANCELLED", null, MDC.get("requestId")));
        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto reversePayment(UUID userId, UUID paymentId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        SplitPayment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
        if (!payment.getPayeeParticipantId().equals(userId) && !payment.getPayerParticipantId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_ACCESS_DENIED);
        }
        if (payment.getStatus() != SplitPaymentStatus.CONFIRMED) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE, "Only confirmed payments can be reversed");
        }
        payment.setStatus(SplitPaymentStatus.REVERSED);
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        auditLogRepository.save(new SplitAuditLog("PAYMENT", saved.getId(), userId, "PAYMENT_REVERSED", null, MDC.get("requestId")));
        outboxEventRepository.save(new SplitOutboxEvent("PAYMENT", saved.getId(), "PAYMENT_REVERSED", "{\"paymentId\":\"" + saved.getId() + "\"}"));
        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto settleWithFriend(
            UUID userId,
            UUID friendId,
            FriendSettleUpRequest request,
            String idempotencyKey) {
        return settleWithFriend(userId, friendId, request, idempotencyKey, BudgetPace.USER_ZONE);
    }

    @Transactional
    public SplitPaymentDto settleWithFriend(
            UUID userId,
            UUID friendId,
            FriendSettleUpRequest request,
            String idempotencyKey,
            ZoneId userZone) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        if (friendId == null || userId.equals(friendId)) {
            throw new SplitApiException(SplitErrorCode.VALIDATION_ERROR, "Cannot record settlement with yourself");
        }

        boolean hasSharedHistory = balanceService.hasSharedHistory(userId, friendId);
        SplitParticipantResolver.FriendAccess access = participantResolver
                .resolveFriendAccess(userId, friendId, hasSharedHistory)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.FRIEND_NOT_FOUND));
        if (!access.canSettle()) {
            throw new SplitApiException(SplitErrorCode.INVALID_SPLIT_PARTICIPANT, "Cannot settle up with a removed or blocked friend");
        }

        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(userId + "|" + friendId + "|" + request.amountMinor() + "|" + request.method() + "|" + request.groupId() + "|" + request.paymentDate() + "|" + request.note())
                : null;

        if (normalizedKey != null) {
            Optional<SplitIdempotencyKey> existing = idempotencyKeyRepository.findByUserIdAndOperationAndIdempotencyKey(
                    userId, "SETTLE_UP", normalizedKey);
            if (existing.isPresent() && existing.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existing.get().getRequestHash().equals(requestHash)) {
                    throw new SplitApiException(SplitErrorCode.IDEMPOTENCY_CONFLICT);
                }
                SplitPayment p = paymentRepository.findById(existing.get().getResourceId())
                        .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
                return toDto(p);
            }
        }

        SplitBalanceService.PairBalanceState state = balanceService.computePairState(userId, friendId);
        long netMinor = state.netAminusB();
        if (netMinor == 0L) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_EXCEEDS_DEBT, "Balance is already settled up");
        }

        boolean recordedByCreditor = netMinor > 0L;
        UUID payerId = recordedByCreditor ? friendId : userId;
        UUID payeeId = recordedByCreditor ? userId : friendId;
        long maxAllowed = recordedByCreditor
                ? netMinor - state.pendingBtoA()
                : (-netMinor) - state.pendingAtoB();

        if (request.amountMinor() > maxAllowed) {
            throw new SplitApiException(
                    SplitErrorCode.PAYMENT_EXCEEDS_DEBT,
                    "Payment amount (" + request.amountMinor() + ") exceeds remaining balance (" + Math.max(0L, maxAllowed) + ")");
        }

        SplitPayment payment = new SplitPayment(
                request.groupId(),
                payerId,
                payeeId,
                request.amountMinor(),
                properties.getDefaultCurrency(),
                request.method(),
                SplitPaymentStatus.CONFIRMED,
                recordedByCreditor,
                access.isGuest() && recordedByCreditor,
                null,
                null,
                request.note(),
                null
        );
        payment.setPaymentDate(request.paymentDate() != null ? request.paymentDate() : BudgetPace.today(clock, userZone));
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new SplitIdempotencyKey(
                    normalizedKey,
                    userId,
                    "SETTLE_UP",
                    requestHash,
                    saved.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        auditLogRepository.save(new SplitAuditLog(
                "PAYMENT",
                saved.getId(),
                userId,
                "SETTLEMENT_RECORDED",
                "{\"amountMinor\":" + request.amountMinor() + ",\"friendId\":\"" + friendId + "\"}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "PAYMENT",
                saved.getId(),
                "PAYMENT_CONFIRMED",
                "{\"paymentId\":\"" + saved.getId() + "\",\"amountMinor\":" + request.amountMinor() + "}"
        ));

        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto undoSettlement(UUID userId, UUID paymentId) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        SplitPayment payment = paymentRepository.findById(paymentId)
                .orElseThrow(() -> new SplitApiException(SplitErrorCode.PAYMENT_NOT_FOUND));
        if (!payment.getPayeeParticipantId().equals(userId) && !payment.getPayerParticipantId().equals(userId)) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_ACCESS_DENIED);
        }
        if (payment.getStatus() != SplitPaymentStatus.CONFIRMED) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE, "Only confirmed settlements can be undone");
        }
        Instant now = Instant.now(clock);
        if (payment.getCreatedAt() != null
                && ChronoUnit.MINUTES.between(payment.getCreatedAt(), now) > properties.getSettlementUndoWindowMinutes()) {
            throw new SplitApiException(SplitErrorCode.INVALID_PAYMENT_STATE, "Settlement undo window has expired");
        }
        payment.setStatus(SplitPaymentStatus.REVERSED);
        SplitPayment saved = paymentRepository.saveAndFlush(payment);

        auditLogRepository.save(new SplitAuditLog(
                "PAYMENT",
                saved.getId(),
                userId,
                "SETTLEMENT_UNDONE",
                "{\"amountMinor\":" + saved.getAmountMinor() + "}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SplitOutboxEvent(
                "PAYMENT",
                saved.getId(),
                "PAYMENT_REVERSED",
                "{\"paymentId\":\"" + saved.getId() + "\"}"
        ));
        return toDto(saved);
    }

    @Transactional
    public SplitPaymentDto forgiveDebt(UUID userId, ForgiveDebtRequest request) {
        rateLimiter.checkAndConsume("split_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        SplitBalanceService.PairBalanceState state = balanceService.computePairState(userId, request.debtorParticipantId());
        long eligibleRemaining = state.netAminusB() - state.pendingBtoA();
        if (request.amountMinor() > eligibleRemaining) {
            throw new SplitApiException(SplitErrorCode.PAYMENT_EXCEEDS_DEBT);
        }

        SplitPayment saved = paymentRepository.saveAndFlush(new SplitPayment(
                request.groupId(),
                request.debtorParticipantId(),
                userId,
                request.amountMinor(),
                properties.getDefaultCurrency(),
                SplitPaymentMethod.OTHER,
                SplitPaymentStatus.FORGIVEN,
                true,
                false,
                null,
                null,
                request.note(),
                null
        ));

        auditLogRepository.save(new SplitAuditLog(
                "PAYMENT",
                saved.getId(),
                userId,
                "DEBT_FORGIVEN",
                "{\"amountMinor\":" + request.amountMinor() + "}",
                MDC.get("requestId")
        ));
        return toDto(saved);
    }

    @Transactional(readOnly = true)
    public List<SplitActivityItemDto> getActivity(UUID userId, int limit) {
        return getActivity(userId, null, limit);
    }

    @Transactional(readOnly = true)
    public List<SplitActivityItemDto> getActivity(UUID userId, String actionFilter, int limit) {
        int clamped = Math.max(1, Math.min(limit, 100));
        Set<UUID> relatedAggregates = new HashSet<>();
        paymentRepository.findInvolvingParticipant(userId).forEach(p -> relatedAggregates.add(p.getId()));

        List<SplitAuditLog> logs = relatedAggregates.isEmpty()
                ? auditLogRepository.findByActorUserIdOrderByCreatedAtDesc(userId, PageRequest.of(0, clamped))
                : auditLogRepository.findByActorUserIdOrAggregateIdInOrderByCreatedAtDesc(
                        userId, relatedAggregates, PageRequest.of(0, clamped));

        return logs.stream()
                .filter(a -> actionFilter == null || actionFilter.isBlank()
                        || a.getAction().equalsIgnoreCase(actionFilter.trim()))
                .map(a -> new SplitActivityItemDto(
                        a.getId(),
                        a.getAggregateType(),
                        a.getAggregateId(),
                        a.getActorUserId(),
                        a.getAction(),
                        a.getDetailsJson(),
                        a.getCreatedAt()))
                .toList();
    }

    private SplitPaymentDto toDto(SplitPayment p) {
        Map<UUID, SplitParticipantResolver.ParticipantInfo> infoMap = participantResolver.resolveAll(
                List.of(p.getPayerParticipantId(), p.getPayeeParticipantId()));
        String payerName = infoMap.getOrDefault(
                p.getPayerParticipantId(), new SplitParticipantResolver.ParticipantInfo(p.getPayerParticipantId(), "User", false)).displayName();
        String payeeName = infoMap.getOrDefault(
                p.getPayeeParticipantId(), new SplitParticipantResolver.ParticipantInfo(p.getPayeeParticipantId(), "User", false)).displayName();
        return new SplitPaymentDto(
                p.getId(),
                p.getGroupId(),
                p.getPayerParticipantId(),
                payerName,
                p.getPayeeParticipantId(),
                payeeName,
                p.getAmountMinor(),
                p.getCurrency(),
                p.getMethod(),
                p.getStatus(),
                p.isRecordedByCreditor(),
                p.isGuestUnverified(),
                p.getReversesPaymentId(),
                p.getProofRef(),
                p.getNote(),
                p.getPaymentDate(),
                p.getExpiresAt(),
                p.getCreatedAt()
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
}
