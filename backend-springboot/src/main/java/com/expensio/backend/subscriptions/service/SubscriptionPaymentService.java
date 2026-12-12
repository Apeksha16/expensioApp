package com.expensio.backend.subscriptions.service;

import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.subscriptions.config.SubscriptionsProperties;
import com.expensio.backend.subscriptions.domain.*;
import com.expensio.backend.subscriptions.dto.*;
import com.expensio.backend.subscriptions.exception.SubscriptionApiException;
import com.expensio.backend.subscriptions.exception.SubscriptionErrorCode;
import com.expensio.backend.subscriptions.repository.*;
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
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class SubscriptionPaymentService {

    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final SubscriptionIdempotencyKeyRepository idempotencyKeyRepository;
    private final SubscriptionAuditLogRepository auditLogRepository;
    private final SubscriptionOutboxEventRepository outboxEventRepository;
    private final ExpenseRepository expenseRepository;
    private final SubscriptionService subscriptionService;
    private final SubscriptionsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public SubscriptionPaymentService(
            SubscriptionRepository subscriptionRepository,
            SubscriptionPaymentRepository paymentRepository,
            SubscriptionIdempotencyKeyRepository idempotencyKeyRepository,
            SubscriptionAuditLogRepository auditLogRepository,
            SubscriptionOutboxEventRepository outboxEventRepository,
            ExpenseRepository expenseRepository,
            SubscriptionService subscriptionService,
            SubscriptionsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(subscriptionRepository, paymentRepository, idempotencyKeyRepository, auditLogRepository,
                outboxEventRepository, expenseRepository, subscriptionService, properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public SubscriptionPaymentService(
            SubscriptionRepository subscriptionRepository,
            SubscriptionPaymentRepository paymentRepository,
            SubscriptionIdempotencyKeyRepository idempotencyKeyRepository,
            SubscriptionAuditLogRepository auditLogRepository,
            SubscriptionOutboxEventRepository outboxEventRepository,
            ExpenseRepository expenseRepository,
            SubscriptionService subscriptionService,
            SubscriptionsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.subscriptionRepository = subscriptionRepository;
        this.paymentRepository = paymentRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.auditLogRepository = auditLogRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.expenseRepository = expenseRepository;
        this.subscriptionService = subscriptionService;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public SubscriptionPaymentResultDto recordPayment(
            UUID userId,
            UUID subscriptionId,
            RecordSubscriptionPaymentRequest request,
            String idempotencyKey) {
        rateLimiter.checkAndConsume("subscription_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Subscription sub = subscriptionRepository.findByIdAndUserIdForUpdate(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));

        ZoneId zone = subscriptionService.resolveZone(sub.getBillingTimezone());
        YearMonth currentYm = YearMonth.now(clock.withZone(zone));
        YearMonth requestedYm = parseBillingMonth(request.billingMonth(), currentYm);

        if (!properties.isAllowHistoricalPayment() && !requestedYm.equals(currentYm)) {
            throw new SubscriptionApiException(SubscriptionErrorCode.HISTORICAL_MONTH_NOT_ALLOWED);
        }

        String billingMonthStr = requestedYm.toString();
        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(subscriptionId + "|" + billingMonthStr + "|" + request.paymentMethod())
                : null;

        if (normalizedKey != null) {
            Optional<SubscriptionIdempotencyKey> existing = idempotencyKeyRepository
                    .findByUserIdAndOperationAndIdempotencyKey(userId, "RECORD_PAYMENT", normalizedKey);
            if (existing.isPresent() && existing.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existing.get().getRequestHash().equals(requestHash)) {
                    throw new SubscriptionApiException(SubscriptionErrorCode.IDEMPOTENCY_CONFLICT);
                }
                SubscriptionPayment existingPayment = paymentRepository.findById(existing.get().getPaymentId())
                        .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.PAYMENT_NOT_FOUND));
                boolean paidCurrent = paymentRepository.findBySubscriptionIdAndBillingMonthAndStatus(
                        subscriptionId, currentYm.toString(), SubscriptionPaymentStatus.CONFIRMED).isPresent();
                return new SubscriptionPaymentResultDto(toDto(existingPayment), subscriptionService.toItemDto(sub, paidCurrent));
            }
        }

        Optional<SubscriptionPayment> activeForMonth = paymentRepository
                .findBySubscriptionIdAndBillingMonthAndStatus(subscriptionId, billingMonthStr, SubscriptionPaymentStatus.CONFIRMED);
        if (activeForMonth.isPresent()) {
            throw new SubscriptionApiException(SubscriptionErrorCode.ALREADY_PAID);
        }

        LocalDate expenseDate = LocalDate.now(clock.withZone(zone));
        Expense linkedExpense = expenseRepository.saveAndFlush(new Expense(
                userId,
                sub.getTitle() + " (Subscription)",
                sub.getAmountMinor(),
                sub.getCurrency(),
                request.paymentMethod(),
                "others",
                expenseDate,
                false
        ));

        SubscriptionPayment savedPayment = paymentRepository.saveAndFlush(new SubscriptionPayment(
                sub.getId(),
                userId,
                billingMonthStr,
                linkedExpense.getId(),
                sub.getAmountMinor(),
                request.paymentMethod()
        ));

        if (sub.getLastPaidMonth() == null || billingMonthStr.compareTo(sub.getLastPaidMonth()) > 0) {
            sub.setLastPaidMonth(billingMonthStr);
            subscriptionRepository.saveAndFlush(sub);
        }

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new SubscriptionIdempotencyKey(
                    normalizedKey,
                    userId,
                    "RECORD_PAYMENT",
                    requestHash,
                    savedPayment.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        auditLogRepository.save(new SubscriptionAuditLog(
                sub.getId(),
                userId,
                "SUBSCRIPTION_PAYMENT_RECORDED",
                "{\"billingMonth\":\"" + billingMonthStr + "\",\"expenseId\":\"" + linkedExpense.getId() + "\"}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new SubscriptionOutboxEvent(
                "SUBSCRIPTION",
                sub.getId(),
                "SUBSCRIPTION_PAYMENT_RECORDED",
                "{\"subscriptionId\":\"" + sub.getId() + "\",\"paymentId\":\"" + savedPayment.getId() + "\",\"expenseId\":\"" + linkedExpense.getId() + "\"}"
        ));

        boolean paidCurrent = requestedYm.equals(currentYm) || paymentRepository.findBySubscriptionIdAndBillingMonthAndStatus(
                subscriptionId, currentYm.toString(), SubscriptionPaymentStatus.CONFIRMED).isPresent();
        return new SubscriptionPaymentResultDto(toDto(savedPayment), subscriptionService.toItemDto(sub, paidCurrent));
    }

    @Transactional(readOnly = true)
    public List<SubscriptionPaymentDto> listPayments(UUID userId, UUID subscriptionId, int page, int size) {
        subscriptionRepository.findByIdAndUserIdAndDeletedAtIsNull(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));
        int clampedSize = Math.max(1, Math.min(size, 50));
        return paymentRepository.findBySubscriptionIdOrderByCreatedAtDesc(
                        subscriptionId, PageRequest.of(Math.max(0, page), clampedSize))
                .stream()
                .map(this::toDto)
                .toList();
    }

    @Transactional
    public SubscriptionPaymentResultDto voidPayment(UUID userId, UUID subscriptionId, UUID paymentId) {
        rateLimiter.checkAndConsume("subscription_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Subscription sub = subscriptionRepository.findByIdAndUserIdForUpdate(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));

        SubscriptionPayment payment = paymentRepository.findByIdAndSubscriptionIdAndUserId(paymentId, subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.PAYMENT_NOT_FOUND));

        if (payment.getStatus() == SubscriptionPaymentStatus.VOIDED) {
            throw new SubscriptionApiException(SubscriptionErrorCode.ALREADY_VOIDED);
        }

        Instant now = Instant.now(clock);
        payment.setStatus(SubscriptionPaymentStatus.VOIDED);
        payment.setVoidedAt(now);
        SubscriptionPayment savedPayment = paymentRepository.saveAndFlush(payment);

        expenseRepository.findByIdAndDeletedAtIsNull(payment.getExpenseId()).ifPresent(exp -> {
            exp.setDeletedAt(now);
            expenseRepository.saveAndFlush(exp);
        });

        List<SubscriptionPayment> remaining = paymentRepository.findBySubscriptionIdAndStatusOrderByBillingMonthDesc(
                subscriptionId, SubscriptionPaymentStatus.CONFIRMED);
        sub.setLastPaidMonth(remaining.isEmpty() ? null : remaining.get(0).getBillingMonth());
        subscriptionRepository.saveAndFlush(sub);

        auditLogRepository.save(new SubscriptionAuditLog(
                sub.getId(),
                userId,
                "SUBSCRIPTION_PAYMENT_VOIDED",
                "{\"paymentId\":\"" + paymentId + "\"}",
                MDC.get("requestId")
        ));

        ZoneId zone = subscriptionService.resolveZone(sub.getBillingTimezone());
        YearMonth currentYm = YearMonth.now(clock.withZone(zone));
        boolean paidCurrent = remaining.stream().anyMatch(p -> p.getBillingMonth().equals(currentYm.toString()));
        return new SubscriptionPaymentResultDto(toDto(savedPayment), subscriptionService.toItemDto(sub, paidCurrent));
    }

    private YearMonth parseBillingMonth(String raw, YearMonth fallback) {
        if (raw == null || raw.isBlank()) {
            return fallback;
        }
        try {
            return YearMonth.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new SubscriptionApiException(SubscriptionErrorCode.INVALID_BILLING_MONTH);
        }
    }

    private SubscriptionPaymentDto toDto(SubscriptionPayment p) {
        return new SubscriptionPaymentDto(
                p.getId(),
                p.getSubscriptionId(),
                p.getBillingMonth(),
                p.getExpenseId(),
                p.getAmountMinor(),
                p.getPaymentMode(),
                p.getStatus(),
                p.getCreatedAt(),
                p.getVoidedAt()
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
