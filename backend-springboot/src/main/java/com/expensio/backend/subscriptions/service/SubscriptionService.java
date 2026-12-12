package com.expensio.backend.subscriptions.service;

import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.subscriptions.config.SubscriptionsProperties;
import com.expensio.backend.subscriptions.domain.*;
import com.expensio.backend.subscriptions.dto.*;
import com.expensio.backend.subscriptions.exception.SubscriptionApiException;
import com.expensio.backend.subscriptions.exception.SubscriptionErrorCode;
import com.expensio.backend.subscriptions.repository.SubscriptionAuditLogRepository;
import com.expensio.backend.subscriptions.repository.SubscriptionPaymentRepository;
import com.expensio.backend.subscriptions.repository.SubscriptionRepository;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.*;
import java.util.stream.Collectors;

@Service
public class SubscriptionService {

    private final SubscriptionRepository subscriptionRepository;
    private final SubscriptionPaymentRepository paymentRepository;
    private final SubscriptionAuditLogRepository auditLogRepository;
    private final SubscriptionsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public SubscriptionService(
            SubscriptionRepository subscriptionRepository,
            SubscriptionPaymentRepository paymentRepository,
            SubscriptionAuditLogRepository auditLogRepository,
            SubscriptionsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(subscriptionRepository, paymentRepository, auditLogRepository, properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public SubscriptionService(
            SubscriptionRepository subscriptionRepository,
            SubscriptionPaymentRepository paymentRepository,
            SubscriptionAuditLogRepository auditLogRepository,
            SubscriptionsProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.subscriptionRepository = subscriptionRepository;
        this.paymentRepository = paymentRepository;
        this.auditLogRepository = auditLogRepository;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional(readOnly = true)
    public SubscriptionsListResponse listSubscriptions(UUID userId) {
        List<Subscription> plans = subscriptionRepository.findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId);
        YearMonth defaultMonth = YearMonth.now(clock.withZone(ZoneId.of(properties.getDefaultTimezone())));
        if (plans.isEmpty()) {
            return new SubscriptionsListResponse(defaultMonth.toString(), 0L, properties.getDefaultCurrency(), List.of());
        }

        List<UUID> planIds = plans.stream().map(Subscription::getId).toList();
        Set<String> months = plans.stream()
                .map(p -> YearMonth.now(clock.withZone(resolveZone(p.getBillingTimezone()))).toString())
                .collect(Collectors.toSet());

        Set<UUID> paidThisMonth = new HashSet<>();
        for (String ym : months) {
            for (SubscriptionPayment p : paymentRepository.findBySubscriptionIdInAndBillingMonthAndStatus(
                    planIds, ym, SubscriptionPaymentStatus.CONFIRMED)) {
                paidThisMonth.add(p.getSubscriptionId());
            }
        }

        long monthlyTotal = 0L;
        List<SubscriptionItemDto> items = new ArrayList<>(plans.size());
        for (Subscription s : plans) {
            monthlyTotal += s.getAmountMinor();
            items.add(toItemDto(s, paidThisMonth.contains(s.getId())));
        }

        return new SubscriptionsListResponse(defaultMonth.toString(), monthlyTotal, properties.getDefaultCurrency(), items);
    }

    @Transactional
    public SubscriptionItemDto createSubscription(UUID userId, CreateSubscriptionRequest request) {
        rateLimiter.checkAndConsume("subscription_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        String trimmedTitle = normalizeTitle(request.title());
        long amountMinor = validateAmount(request.amountMinor());
        String tz = validateTimezone(request.billingTimezone());
        String category = request.category() != null && !request.category().isBlank() ? request.category().trim() : "Others";
        String icon = request.icon() != null && !request.icon().isBlank() ? request.icon().trim() : null;

        Subscription saved = subscriptionRepository.saveAndFlush(new Subscription(
                userId,
                trimmedTitle,
                amountMinor,
                properties.getDefaultCurrency(),
                category,
                icon,
                request.billingDay(),
                tz
        ));

        auditLogRepository.save(new SubscriptionAuditLog(
                saved.getId(),
                userId,
                "SUBSCRIPTION_CREATED",
                "{\"amountMinor\":" + amountMinor + ",\"billingDay\":" + request.billingDay() + "}",
                MDC.get("requestId")
        ));

        return toItemDto(saved, false);
    }

    @Transactional(readOnly = true)
    public SubscriptionItemDto getSubscription(UUID userId, UUID subscriptionId) {
        Subscription sub = subscriptionRepository.findByIdAndUserIdAndDeletedAtIsNull(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));
        YearMonth currentYm = YearMonth.now(clock.withZone(resolveZone(sub.getBillingTimezone())));
        boolean paid = paymentRepository.findBySubscriptionIdAndBillingMonthAndStatus(
                subscriptionId, currentYm.toString(), SubscriptionPaymentStatus.CONFIRMED).isPresent();
        return toItemDto(sub, paid);
    }

    @Transactional
    public SubscriptionItemDto updateSubscription(UUID userId, UUID subscriptionId, UpdateSubscriptionRequest request) {
        rateLimiter.checkAndConsume("subscription_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Subscription sub = subscriptionRepository.findByIdAndUserIdForUpdate(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));

        if (request.version() != null && !request.version().equals(sub.getVersion())) {
            throw new SubscriptionApiException(SubscriptionErrorCode.VERSION_CONFLICT);
        }

        if (request.title() != null) {
            sub.setTitle(normalizeTitle(request.title()));
        }
        if (request.amountMinor() != null) {
            sub.setAmountMinor(validateAmount(request.amountMinor()));
        }
        if (request.category() != null && !request.category().isBlank()) {
            sub.setCategory(request.category().trim());
        }
        if (request.icon() != null) {
            sub.setIcon(request.icon().isBlank() ? null : request.icon().trim());
        }
        if (request.billingDay() != null) {
            sub.setBillingDay(request.billingDay());
        }
        if (request.billingTimezone() != null) {
            sub.setBillingTimezone(validateTimezone(request.billingTimezone()));
        }
        if (sub.getVersion() != null) {
            sub.setVersion(sub.getVersion() + 1L);
        }

        Subscription saved = subscriptionRepository.saveAndFlush(sub);

        auditLogRepository.save(new SubscriptionAuditLog(
                saved.getId(),
                userId,
                "SUBSCRIPTION_UPDATED",
                "{\"amountMinor\":" + saved.getAmountMinor() + ",\"billingDay\":" + saved.getBillingDay() + "}",
                MDC.get("requestId")
        ));

        YearMonth currentYm = YearMonth.now(clock.withZone(resolveZone(saved.getBillingTimezone())));
        boolean paid = paymentRepository.findBySubscriptionIdAndBillingMonthAndStatus(
                subscriptionId, currentYm.toString(), SubscriptionPaymentStatus.CONFIRMED).isPresent();
        return toItemDto(saved, paid);
    }

    @Transactional
    public void deleteSubscription(UUID userId, UUID subscriptionId) {
        rateLimiter.checkAndConsume("subscription_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Subscription sub = subscriptionRepository.findByIdAndUserIdForUpdate(subscriptionId, userId)
                .orElseThrow(() -> new SubscriptionApiException(SubscriptionErrorCode.SUBSCRIPTION_NOT_FOUND));

        sub.setDeletedAt(Instant.now(clock));
        subscriptionRepository.saveAndFlush(sub);

        auditLogRepository.save(new SubscriptionAuditLog(
                subscriptionId,
                userId,
                "SUBSCRIPTION_DELETED",
                null,
                MDC.get("requestId")
        ));
    }

    public SubscriptionItemDto toItemDto(Subscription sub, boolean paidCurrentMonth) {
        ZoneId zone = resolveZone(sub.getBillingTimezone());
        YearMonth currentYm = YearMonth.now(clock.withZone(zone));
        LocalDate effectiveDue = clampDueDate(currentYm, sub.getBillingDay());
        LocalDate nextBilling = paidCurrentMonth
                ? clampDueDate(currentYm.plusMonths(1), sub.getBillingDay())
                : effectiveDue;
        String status = paidCurrentMonth ? "PAID" : "UPCOMING";

        return new SubscriptionItemDto(
                sub.getId(),
                sub.getTitle(),
                sub.getAmountMinor(),
                sub.getCurrency(),
                sub.getCategory(),
                sub.getIcon(),
                sub.getBillingDay(),
                sub.getBillingTimezone(),
                currentYm.toString(),
                status,
                effectiveDue,
                nextBilling,
                sub.getLastPaidMonth(),
                sub.getVersion(),
                sub.getCreatedAt(),
                sub.getUpdatedAt()
        );
    }

    public static LocalDate clampDueDate(YearMonth ym, short billingDay) {
        int clampedDay = Math.min(billingDay, ym.lengthOfMonth());
        return ym.atDay(clampedDay);
    }

    public ZoneId resolveZone(String tz) {
        try {
            return ZoneId.of(tz != null && !tz.isBlank() ? tz : properties.getDefaultTimezone());
        } catch (Exception ex) {
            throw new SubscriptionApiException(SubscriptionErrorCode.INVALID_TIMEZONE);
        }
    }

    private String normalizeTitle(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new SubscriptionApiException(SubscriptionErrorCode.VALIDATION_ERROR, "title is required");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > 160) {
            throw new SubscriptionApiException(SubscriptionErrorCode.VALIDATION_ERROR, "title must not exceed 160 characters");
        }
        return trimmed;
    }

    private long validateAmount(Long amountMinor) {
        if (amountMinor == null || amountMinor < properties.getMinAmountMinor() || amountMinor > properties.getMaxAmountMinor()) {
            throw new SubscriptionApiException(SubscriptionErrorCode.VALIDATION_ERROR, "amountMinor out of allowed bounds");
        }
        return amountMinor;
    }

    private String validateTimezone(String rawTz) {
        String candidate = rawTz != null && !rawTz.isBlank() ? rawTz.trim() : properties.getDefaultTimezone();
        resolveZone(candidate);
        return candidate;
    }
}
