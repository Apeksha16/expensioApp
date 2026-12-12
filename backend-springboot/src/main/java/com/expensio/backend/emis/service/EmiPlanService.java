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
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.*;

@Service
public class EmiPlanService {

    private final EmiPlanRepository planRepository;
    private final EmiInstallmentRepository installmentRepository;
    private final EmiPaymentRepository paymentRepository;
    private final EmiAuditLogRepository auditLogRepository;
    private final EmisProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;

    public EmiPlanService(
            EmiPlanRepository planRepository,
            EmiInstallmentRepository installmentRepository,
            EmiPaymentRepository paymentRepository,
            EmiAuditLogRepository auditLogRepository,
            EmisProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(planRepository, installmentRepository, paymentRepository, auditLogRepository,
                properties, rateLimiter, Clock.systemUTC());
    }

    @Autowired
    public EmiPlanService(
            EmiPlanRepository planRepository,
            EmiInstallmentRepository installmentRepository,
            EmiPaymentRepository paymentRepository,
            EmiAuditLogRepository auditLogRepository,
            EmisProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.planRepository = planRepository;
        this.installmentRepository = installmentRepository;
        this.paymentRepository = paymentRepository;
        this.auditLogRepository = auditLogRepository;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public EmiPlanDto createPlan(UUID userId, CreateEmiPlanRequest request) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        String title = normalizeTitle(request.title());
        long amount = validateAmount(request.monthlyAmountMinor());
        YearMonth firstYm = parseYearMonth(request.firstInstallmentMonth());
        String tz = validateTimezone(request.timezone());
        int totalMonths = request.totalMonths();
        int historicalPaidCount = request.historicalPaidCount() != null ? request.historicalPaidCount() : 0;
        if (historicalPaidCount < 0 || historicalPaidCount > totalMonths) {
            throw new EmiApiException(EmiErrorCode.VALIDATION_ERROR, "historicalPaidCount must be between 0 and totalMonths");
        }

        YearMonth lastYm = firstYm.plusMonths(totalMonths - 1L);
        String category = request.category() != null && !request.category().isBlank() ? request.category().trim() : "General";

        EmiPlan plan = new EmiPlan(
                userId,
                title,
                category,
                request.icon(),
                request.lenderLabel(),
                request.notes(),
                amount,
                properties.getDefaultCurrency(),
                request.dueDay(),
                totalMonths,
                firstYm.toString(),
                lastYm.toString(),
                tz,
                historicalPaidCount
        );
        if (historicalPaidCount == totalMonths) {
            plan.setStatus(EmiPlanStatus.COMPLETED);
        }

        EmiPlan saved = planRepository.saveAndFlush(plan);

        List<EmiInstallment> generated = new ArrayList<>(totalMonths);
        for (int seq = 1; seq <= totalMonths; seq++) {
            YearMonth ym = firstYm.plusMonths(seq - 1L);
            LocalDate dueDate = clampDueDate(ym, request.dueDay());
            boolean hist = seq <= historicalPaidCount;
            generated.add(installmentRepository.save(new EmiInstallment(
                    saved.getId(), seq, ym.toString(), dueDate, amount, hist)));
        }

        auditLogRepository.save(new EmiAuditLog(
                saved.getId(),
                userId,
                "EMI_PLAN_CREATED",
                "{\"totalMonths\":" + totalMonths + ",\"monthlyAmountMinor\":" + amount + "}",
                MDC.get("requestId")
        ));

        return toPlanDto(saved, generated, Map.of());
    }

    @Transactional(readOnly = true)
    public List<EmiPlanDto> listPlans(UUID userId, EmiPlanStatus statusFilter) {
        List<EmiPlan> plans = statusFilter != null
                ? planRepository.findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(userId, statusFilter)
                : planRepository.findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId);
        if (plans.isEmpty()) {
            return List.of();
        }
        List<UUID> planIds = plans.stream().map(EmiPlan::getId).toList();
        Map<UUID, List<EmiInstallment>> installmentsByPlan = new HashMap<>();
        for (EmiInstallment inst : installmentRepository.findByEmiIdInOrderBySequenceNumberAsc(planIds)) {
            installmentsByPlan.computeIfAbsent(inst.getEmiId(), k -> new ArrayList<>()).add(inst);
        }
        Map<UUID, Map<UUID, UUID>> activePaymentByPlan = new HashMap<>();
        for (EmiPayment p : paymentRepository.findByEmiIdInAndStatus(planIds, EmiPaymentStatus.CONFIRMED)) {
            activePaymentByPlan.computeIfAbsent(p.getEmiId(), k -> new HashMap<>())
                    .put(p.getInstallmentId(), p.getId());
        }

        return plans.stream()
                .map(p -> toPlanDto(
                        p,
                        installmentsByPlan.getOrDefault(p.getId(), List.of()),
                        activePaymentByPlan.getOrDefault(p.getId(), Map.of())))
                .toList();
    }

    @Transactional(readOnly = true)
    public EmiPlanDto getPlan(UUID userId, UUID emiId) {
        EmiPlan plan = planRepository.findByIdAndUserIdAndDeletedAtIsNull(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        List<EmiInstallment> installments = installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId);
        Map<UUID, UUID> activePayments = activePaymentMap(emiId);
        return toPlanDto(plan, installments, activePayments);
    }

    @Transactional
    public EmiPlanDto updatePlan(UUID userId, UUID emiId, UpdateEmiPlanRequest request) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        if (request.version() != null && !request.version().equals(plan.getVersion())) {
            throw new EmiApiException(EmiErrorCode.VERSION_CONFLICT);
        }

        if (request.title() != null) plan.setTitle(normalizeTitle(request.title()));
        if (request.category() != null && !request.category().isBlank()) plan.setCategory(request.category().trim());
        if (request.icon() != null) plan.setIcon(request.icon().isBlank() ? null : request.icon().trim());
        if (request.lenderLabel() != null) plan.setLenderLabel(request.lenderLabel());
        if (request.notes() != null) plan.setNotes(request.notes());

        List<EmiInstallment> installments = installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId);
        Map<UUID, UUID> activePayments = activePaymentMap(emiId);

        if (request.dueDay() != null) {
            plan.setDueDay(request.dueDay());
            for (EmiInstallment inst : installments) {
                if (!inst.isHistoricalPaid() && !activePayments.containsKey(inst.getId())) {
                    inst.setDueDate(clampDueDate(YearMonth.parse(inst.getInstallmentMonth()), request.dueDay()));
                    installmentRepository.save(inst);
                }
            }
        }
        if (request.monthlyAmountMinor() != null) {
            long newAmt = validateAmount(request.monthlyAmountMinor());
            plan.setMonthlyAmountMinor(newAmt);
            for (EmiInstallment inst : installments) {
                if (!inst.isHistoricalPaid() && !activePayments.containsKey(inst.getId())) {
                    inst.setExpectedAmountMinor(newAmt);
                    installmentRepository.save(inst);
                }
            }
        }
        if (request.totalMonths() != null && request.totalMonths() != plan.getTotalMonths()) {
            int highestPaidSeq = 0;
            for (EmiInstallment inst : installments) {
                if (inst.isHistoricalPaid() || activePayments.containsKey(inst.getId())) {
                    highestPaidSeq = Math.max(highestPaidSeq, inst.getSequenceNumber());
                }
            }
            if (request.totalMonths() < highestPaidSeq) {
                throw new EmiApiException(EmiErrorCode.SCHEDULE_CONFLICT);
            }
            if (request.totalMonths() > plan.getTotalMonths()) {
                YearMonth firstYm = YearMonth.parse(plan.getFirstInstallmentMonth());
                for (int seq = plan.getTotalMonths() + 1; seq <= request.totalMonths(); seq++) {
                    YearMonth ym = firstYm.plusMonths(seq - 1L);
                    EmiInstallment added = installmentRepository.save(new EmiInstallment(
                            plan.getId(), seq, ym.toString(), clampDueDate(ym, plan.getDueDay()),
                            plan.getMonthlyAmountMinor(), false));
                    installments.add(added);
                }
            } else {
                Iterator<EmiInstallment> it = installments.iterator();
                while (it.hasNext()) {
                    EmiInstallment inst = it.next();
                    if (inst.getSequenceNumber() > request.totalMonths()) {
                        installmentRepository.delete(inst);
                        it.remove();
                    }
                }
            }
            plan.setTotalMonths(request.totalMonths());
            YearMonth lastYm = YearMonth.parse(plan.getFirstInstallmentMonth()).plusMonths(request.totalMonths() - 1L);
            plan.setLastInstallmentMonth(lastYm.toString());
        }

        if (plan.getVersion() != null) plan.setVersion(plan.getVersion() + 1L);
        EmiPlan saved = planRepository.saveAndFlush(plan);

        auditLogRepository.save(new EmiAuditLog(saved.getId(), userId, "EMI_PLAN_UPDATED", null, MDC.get("requestId")));
        return toPlanDto(saved, installments, activePayments);
    }

    @Transactional
    public EmiPlanDto archivePlan(UUID userId, UUID emiId) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        plan.setStatus(EmiPlanStatus.ARCHIVED);
        plan.setArchivedAt(Instant.now(clock));
        EmiPlan saved = planRepository.saveAndFlush(plan);
        auditLogRepository.save(new EmiAuditLog(saved.getId(), userId, "EMI_PLAN_ARCHIVED", null, MDC.get("requestId")));
        return toPlanDto(saved, installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId), activePaymentMap(emiId));
    }

    @Transactional
    public EmiPlanDto restorePlan(UUID userId, UUID emiId) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        List<EmiInstallment> installments = installmentRepository.findByEmiIdOrderBySequenceNumberAsc(emiId);
        Map<UUID, UUID> activePayments = activePaymentMap(emiId);
        boolean allFulfilled = installments.stream()
                .allMatch(i -> i.isHistoricalPaid() || activePayments.containsKey(i.getId()));
        plan.setStatus(allFulfilled ? EmiPlanStatus.COMPLETED : EmiPlanStatus.ACTIVE);
        plan.setArchivedAt(null);
        EmiPlan saved = planRepository.saveAndFlush(plan);
        auditLogRepository.save(new EmiAuditLog(saved.getId(), userId, "EMI_PLAN_RESTORED", null, MDC.get("requestId")));
        return toPlanDto(saved, installments, activePayments);
    }

    @Transactional
    public void deletePlan(UUID userId, UUID emiId) {
        rateLimiter.checkAndConsume("emi_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);
        EmiPlan plan = planRepository.findByIdAndUserIdForUpdate(emiId, userId)
                .orElseThrow(() -> new EmiApiException(EmiErrorCode.EMI_NOT_FOUND));
        plan.setStatus(EmiPlanStatus.DELETED);
        plan.setDeletedAt(Instant.now(clock));
        planRepository.saveAndFlush(plan);
        auditLogRepository.save(new EmiAuditLog(emiId, userId, "EMI_PLAN_DELETED", null, MDC.get("requestId")));
    }

    @Transactional(readOnly = true)
    public EmiSummaryResponse getSummary(UUID userId, String monthParam) {
        YearMonth ym = monthParam != null && !monthParam.isBlank()
                ? parseYearMonth(monthParam)
                : YearMonth.now(clock.withZone(ZoneId.of(properties.getDefaultTimezone())));
        String ymStr = ym.toString();

        List<EmiPlan> plans = planRepository.findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc(userId);
        int activeCount = (int) plans.stream().filter(p -> p.getStatus() == EmiPlanStatus.ACTIVE).count();
        int completedCount = (int) plans.stream().filter(p -> p.getStatus() == EmiPlanStatus.COMPLETED).count();

        if (plans.isEmpty()) {
            return new EmiSummaryResponse(ymStr, 0L, 0L, 0L, 0L, 0, 0, Instant.now(clock));
        }

        List<UUID> planIds = plans.stream().map(EmiPlan::getId).toList();
        Map<UUID, EmiPlan> planMap = new HashMap<>();
        plans.forEach(p -> planMap.put(p.getId(), p));
        Map<UUID, UUID> activePayments = new HashMap<>();
        paymentRepository.findByEmiIdInAndStatus(planIds, EmiPaymentStatus.CONFIRMED)
                .forEach(p -> activePayments.put(p.getInstallmentId(), p.getId()));

        long commitment = 0L;
        long paid = 0L;
        long due = 0L;
        long overdue = 0L;

        for (EmiInstallment inst : installmentRepository.findByEmiIdInOrderBySequenceNumberAsc(planIds)) {
            EmiPlan parent = planMap.get(inst.getEmiId());
            if (parent == null || parent.getStatus() == EmiPlanStatus.ARCHIVED) {
                continue;
            }
            LocalDate today = LocalDate.now(clock.withZone(resolveZone(parent.getTimezone())));
            InstallmentStatus st = computeStatus(inst, activePayments.containsKey(inst.getId()), today);
            if (inst.getInstallmentMonth().equals(ymStr)) {
                commitment += inst.getExpectedAmountMinor();
                if (st == InstallmentStatus.PAID || st == InstallmentStatus.HISTORICAL_PAID) {
                    paid += inst.getExpectedAmountMinor();
                } else if (st == InstallmentStatus.DUE || st == InstallmentStatus.UPCOMING) {
                    due += inst.getExpectedAmountMinor();
                }
            }
            if (st == InstallmentStatus.OVERDUE) {
                overdue += inst.getExpectedAmountMinor();
            }
        }

        return new EmiSummaryResponse(ymStr, commitment, paid, due, overdue, activeCount, completedCount, Instant.now(clock));
    }

    @Transactional(readOnly = true)
    public List<EmiInstallmentDto> getDueInstallments(UUID userId, LocalDate from, LocalDate to) {
        LocalDate start = from != null ? from : LocalDate.now(clock.withZone(ZoneId.of(properties.getDefaultTimezone())));
        LocalDate end = to != null ? to : start.plusDays(30);
        List<EmiPlan> activePlans = planRepository.findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc(
                userId, EmiPlanStatus.ACTIVE);
        if (activePlans.isEmpty()) {
            return List.of();
        }
        List<UUID> planIds = activePlans.stream().map(EmiPlan::getId).toList();
        Map<UUID, EmiPlan> planMap = new HashMap<>();
        activePlans.forEach(p -> planMap.put(p.getId(), p));
        Map<UUID, UUID> activePayments = new HashMap<>();
        paymentRepository.findByEmiIdInAndStatus(planIds, EmiPaymentStatus.CONFIRMED)
                .forEach(p -> activePayments.put(p.getInstallmentId(), p.getId()));

        return installmentRepository.findByEmiIdInAndDueDateBetweenOrderByDueDateAsc(planIds, start, end).stream()
                .filter(i -> !i.isHistoricalPaid() && !activePayments.containsKey(i.getId()))
                .map(i -> {
                    EmiPlan parent = planMap.get(i.getEmiId());
                    LocalDate today = LocalDate.now(clock.withZone(resolveZone(parent.getTimezone())));
                    return toInstallmentDto(i, null, today);
                })
                .toList();
    }

    public EmiPlanDto toPlanDto(EmiPlan plan, List<EmiInstallment> installments, Map<UUID, UUID> activePayments) {
        LocalDate today = LocalDate.now(clock.withZone(resolveZone(plan.getTimezone())));
        int paidCount = 0;
        LocalDate nextDue = null;
        for (EmiInstallment inst : installments) {
            boolean fulfilled = inst.isHistoricalPaid() || activePayments.containsKey(inst.getId());
            if (fulfilled) {
                paidCount++;
            } else if (nextDue == null || inst.getDueDate().isBefore(nextDue)) {
                nextDue = inst.getDueDate();
            }
        }
        int remaining = Math.max(0, plan.getTotalMonths() - paidCount);
        return new EmiPlanDto(
                plan.getId(),
                plan.getTitle(),
                plan.getCategory(),
                plan.getIcon(),
                plan.getLenderLabel(),
                plan.getNotes(),
                plan.getMonthlyAmountMinor(),
                plan.getCurrency(),
                plan.getDueDay(),
                plan.getTotalMonths(),
                plan.getFirstInstallmentMonth(),
                plan.getLastInstallmentMonth(),
                plan.getTimezone(),
                plan.getStatus(),
                plan.getHistoricalPaidCount(),
                paidCount,
                remaining,
                nextDue,
                plan.getVersion(),
                plan.getCreatedAt(),
                plan.getUpdatedAt()
        );
    }

    public EmiInstallmentDto toInstallmentDto(EmiInstallment inst, UUID activePaymentId, LocalDate todayInTz) {
        InstallmentStatus status = computeStatus(inst, activePaymentId != null, todayInTz);
        return new EmiInstallmentDto(
                inst.getId(),
                inst.getEmiId(),
                inst.getSequenceNumber(),
                inst.getInstallmentMonth(),
                inst.getDueDate(),
                inst.getExpectedAmountMinor(),
                status,
                activePaymentId
        );
    }

    public InstallmentStatus computeStatus(EmiInstallment inst, boolean hasConfirmedPayment, LocalDate todayInTz) {
        if (hasConfirmedPayment) return InstallmentStatus.PAID;
        if (inst.isHistoricalPaid()) return InstallmentStatus.HISTORICAL_PAID;
        if (inst.getDueDate().isBefore(todayInTz)) return InstallmentStatus.OVERDUE;
        if (inst.getDueDate().equals(todayInTz)) return InstallmentStatus.DUE;
        return InstallmentStatus.UPCOMING;
    }

    public Map<UUID, UUID> activePaymentMap(UUID emiId) {
        Map<UUID, UUID> map = new HashMap<>();
        paymentRepository.findByEmiIdAndStatus(emiId, EmiPaymentStatus.CONFIRMED)
                .forEach(p -> map.put(p.getInstallmentId(), p.getId()));
        return map;
    }

    public static LocalDate clampDueDate(YearMonth ym, short dueDay) {
        return ym.atDay(Math.min(dueDay, ym.lengthOfMonth()));
    }

    public ZoneId resolveZone(String tz) {
        try {
            return ZoneId.of(tz != null && !tz.isBlank() ? tz : properties.getDefaultTimezone());
        } catch (Exception ex) {
            throw new EmiApiException(EmiErrorCode.INVALID_TIMEZONE);
        }
    }

    private YearMonth parseYearMonth(String raw) {
        try {
            return YearMonth.parse(raw.trim());
        } catch (DateTimeParseException ex) {
            throw new EmiApiException(EmiErrorCode.INVALID_MONTH_FORMAT);
        }
    }

    private String normalizeTitle(String raw) {
        if (raw == null || raw.trim().isEmpty()) {
            throw new EmiApiException(EmiErrorCode.VALIDATION_ERROR, "title is required");
        }
        String trimmed = raw.trim();
        if (trimmed.length() > 50) {
            throw new EmiApiException(EmiErrorCode.VALIDATION_ERROR, "title must not exceed 50 characters");
        }
        return trimmed;
    }

    private long validateAmount(Long amount) {
        if (amount == null || amount < properties.getMinAmountMinor() || amount > properties.getMaxAmountMinor()) {
            throw new EmiApiException(EmiErrorCode.VALIDATION_ERROR, "monthlyAmountMinor out of allowed bounds");
        }
        return amount;
    }

    private String validateTimezone(String tz) {
        String candidate = tz != null && !tz.isBlank() ? tz.trim() : properties.getDefaultTimezone();
        resolveZone(candidate);
        return candidate;
    }
}
