package com.expensio.backend.emis.service;

import com.expensio.backend.emis.config.EmisProperties;
import com.expensio.backend.emis.domain.*;
import com.expensio.backend.emis.dto.*;
import com.expensio.backend.emis.exception.EmiApiException;
import com.expensio.backend.emis.exception.EmiErrorCode;
import com.expensio.backend.emis.repository.*;
import com.expensio.backend.friends.config.FriendsRateLimiter;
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
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class EmiPaymentService {

    private final EmiPlanRepository planRepository;
    private final EmiInstallmentRepository installmentRepository;
    private final EmiPaymentRepository paymentRepository;
    private final EmiIdempotencyKeyRepository idempotencyKeyRepository;
    private final EmiAuditLogRepository auditLogRepository;
    private final EmiOutboxEventRepository outboxEventRepository;
    private final EmiPlanService planService;
    private final EmisProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public EmiPaymentService(
            EmiPlanRepository planRepository,
            EmiInstallmentRepository installmentRepository,
            EmiPaymentRepository paymentRepository,
            EmiIdempotencyKeyRepository idempotencyKeyRepository,
            EmiAuditLogRepository auditLogRepository,
            EmiOutboxEventRepository outboxEventRepository,
            EmiPlanService planService,
            EmisProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(planRepository, installmentRepository, paymentRepository, idempotencyKeyRepository,
                auditLogRepository, outboxEventRepository, planService, properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public EmiPaymentService(
            EmiPlanRepository planRepository,
            EmiInstallmentRepository installmentRepository,
            EmiPaymentRepository paymentRepository,
            EmiIdempotencyKeyRepository idempotencyKeyRepository,
            EmiAuditLogRepository auditLogRepository,
            EmiOutboxEventRepository outboxEventRepository,
            EmiPlanService planService,
            EmisProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.planRepository = planRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.auditLogRepository = auditLogRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.planService = planService;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional(readOnly = true)
    public List<EmiInstallmentDto> getInstallments(UUID userId, UUID emiId) {
        EmiPlan plan = planRepository.findByIdAndUserIdAndDeletedAtIsNull(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        LocalDate today = LocalDate.now(clock.withZone(planService.resolveZone(plan.getTimezone())));
        Map<UUID, UUID> activePayments = planService.activePaymentMap(emiId);
        return installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId).stream()
                .map(i -> planService.toInstallmentDto(i, activePayments.get(i.getId()), today))
                .toList();
    }

    @Transactional
    public EmiPaymentResultDto recordPayment(
            UUID userId,
            UUID emiId,
            UUID installmentId,
            RecordEmiPaymentRequest request,
            String idempotencyKey) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));

        EmiInstallment installment = installmentRepository.findByIdAndEmiIdForUpdate(installmentId, emiId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.INSTALLMENT_NOT_FOUND));

        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(emiId + "|" + installmentId + "|" + request.paymentMethod() + "|" + request.note())
                : null;

        if (normalizedKey != null) {
            Optional<EmiIdempotencyKey> existing = idempotencyKeyRepository
                    .findByUserIdAndOperationAndIdempotencyKey(userId, "RECORD_EMI_PAYMENT", normalizedKey);
            if (existing.isPresent() && existing.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existing.get().getRequestHash().equals(requestHash)) {
                    throw new EmiApiException(EmiErrorCode.IDEMPOTENCY_CONFLICT);
                }
                EmiPayment existingPayment = paymentRepository.findById(existing.get().getPaymentId())
                        .orElseThrow(() -> new EmiApiException(EmiErrorCode.PAYMENT_NOT_FOUND));
                return buildResult(plan, installment, existingPayment);
            }
        }

        if (installment.isHistoricalPaid()
                || paymentRepository.findByInstallmentIdAndStatus(installmentId, EmiPaymentStatus.CONFIRMED).isPresent()) {
            throw new EmiApiException(EmiErrorCode.ALREADY_PAID);
        }

        LocalDate today = LocalDate.now(clock.withZone(planService.resolveZone(plan.getTimezone())));
        if (!properties.isAllowAdvancePayment() && installment.getDueDate().isAfter(today)) {
            throw new EmiApiException(EmiErrorCode.ADVANCE_PAYMENT_NOT_ALLOWED);
        }

        EmiPayment savedPayment = paymentRepository.saveAndFlush(new EmiPayment(
                emiId,
                installmentId,
                userId,
                installment.getExpectedAmountMinor(),
                request.paymentMethod(),
                Instant.now(clock),
                request.note()
        ));

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new EmiIdempotencyKey(
                    normalizedKey,
                    userId,
                    "RECORD_EMI_PAYMENT",
                    requestHash,
                    savedPayment.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        List<EmiInstallment> allInstallments = installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId);
        Map<UUID, UUID> activePayments = planService.activePaymentMap(emiId);
        activePayments.put(installmentId, savedPayment.getId());

        boolean allFulfilled = allInstallments.stream()
                .allMatch(i -> i.isHistoricalPaid() || activePayments.containsKey(i.getId()));
        if (allFulfilled && plan.getStatus() == EmiPlanStatus.ACTIVE) {
            plan.setStatus(EmiPlanStatus.COMPLETED);
            planRepository.saveAndFlush(plan);
        }

        auditLogRepository.save(new EmiAuditLog(
                emiId,
                userId,
                "EMI_PAYMENT_RECORDED",
                "{\"installmentId\":\"" + installmentId + "\",\"amountMinor\":" + savedPayment.getAmountMinor() + "}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new EmiOutboxEvent(
                "EMI",
                emiId,
                "EMI_PAYMENT_RECORDED",
                "{\"emiId\":\"" + emiId + "\",\"paymentId\":\"" + savedPayment.getId() + "\"}"
        ));

        return new EmiPaymentResultDto(
                toPaymentDto(savedPayment),
                planService.toPlanDto(plan, allInstallments, activePayments),
                planService.toInstallmentDto(installment, savedPayment.getId(), today)
        );
    }

    @Transactional(readOnly = true)
    public List<EmiPaymentDto> listPayments(UUID userId, UUID emiId, int page, int size) {
        planRepository.findByIdAndUserIdAndDeletedAtIsNull(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        int clampedSize = Math.max(1, Math.min(size, 50));
        return paymentRepository.findByEmiIdOrderByCreatedAtDesc(emiId, PageRequest.of(Math.max(0, page), clampedSize))
                .stream()
                .map(this::toPaymentDto)
                .toList();
    }

    @Transactional
    public EmiPaymentResultDto reversePayment(UUID userId, UUID emiId, UUID paymentId, ReverseEmiPaymentRequest request) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));

        EmiPayment payment = paymentRepository.findByIdAndEmiIdAndUserId(paymentId, emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.PAYMENT_NOT_FOUND));

        if (payment.getStatus() == EmiPaymentStatus.REVERSED) {
            throw new EmiApiException(EmiErrorCode.ALREADY_REVERSED);
        }

        payment.setStatus(EmiPaymentStatus.REVERSED);
        payment.setReversedAt(Instant.now(clock));
        payment.setReversalReason(request != null ? request.reason() : null);
        EmiPayment saved = paymentRepository.saveAndFlush(payment);

        if (plan.getStatus() == EmiPlanStatus.COMPLETED) {
            plan.setStatus(EmiPlanStatus.ACTIVE);
            planRepository.saveAndFlush(plan);
        }

        auditLogRepository.save(new EmiAuditLog(
                emiId,
                userId,
                "EMI_PAYMENT_REVERSED",
                "{\"paymentId\":\"" + paymentId + "\"}",
                MDC.get("requestId")
        ));
        outboxEventRepository.save(new EmiOutboxEvent(
                "EMI",
                emiId,
                "EMI_PAYMENT_REVERSED",
                "{\"emiId\":\"" + emiId + "\",\"paymentId\":\"" + paymentId + "\"}"
        ));

        EmiInstallment installment = installmentRepository.findByIdAndEmiIdForUpdate(payment.getInstallmentId(), emiId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.INSTALLMENT_NOT_FOUND));
        return buildResult(plan, installment, saved);
    }

    private EmiPaymentResultDto buildResult(EmiPlan plan, EmiInstallment installment, EmiPayment payment) {
        List<EmiInstallment> all = installmentRepository.findByEmiIdOrderBySequenceNumberAsc(plan.getId());
        Map<UUID, UUID> activePayments = planService.activePaymentMap(plan.getId());
        LocalDate today = LocalDate.now(clock.withZone(planService.resolveZone(plan.getTimezone())));
        return new EmiPaymentResultDto(
                toPaymentDto(payment),
                planService.toPlanDto(plan, all, activePayments),
                planService.toInstallmentDto(installment, activePayments.get(installment.getId()), today)
        );
    }

    private EmiPaymentDto toPaymentDto(EmiPayment p) {
        return new EmiPaymentDto(
                p.getId(),
                p.getEmiId(),
                p.getInstallmentId(),
                p.getAmountMinor(),
                p.getPaymentMethod(),
                p.getPaidAt(),
                p.getNote(),
                p.getStatus(),
                p.getReversedAt(),
                p.getReversalReason()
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
