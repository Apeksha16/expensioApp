package com.expensio.backend.expenses.service;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.realtime.BudgetMonthSignal;
import com.expensio.backend.budgets.service.BudgetAlertService;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.*;
import com.expensio.backend.expenses.dto.*;
import com.expensio.backend.expenses.exception.ExpenseApiException;
import com.expensio.backend.expenses.exception.ExpenseErrorCode;
import com.expensio.backend.expenses.policy.DefaultExpenseSettlementPolicy;
import com.expensio.backend.expenses.policy.ExpenseSettlementPolicy;
import com.expensio.backend.expenses.repository.*;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.friends.domain.Friendship;
import com.expensio.backend.friends.domain.FriendshipStatus;
import com.expensio.backend.friends.repository.FriendshipRepository;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class ExpenseCommandService {

    private final ExpenseRepository expenseRepository;
    private final ExpenseParticipantRepository participantRepository;
    private final ExpenseIdempotencyKeyRepository idempotencyKeyRepository;
    private final ExpenseAuditLogRepository auditLogRepository;
    private final ExpenseOutboxEventRepository outboxEventRepository;
    private final BudgetRepository budgetRepository;
    private final FriendshipRepository friendshipRepository;
    private final ExpenseReadService expenseReadService;
    private final ExpenseSettlementPolicy settlementPolicy;
    private final ExpensesProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private final Clock clock;
    private BudgetMonthSignal budgetMonthSignal;
    private BudgetAlertService budgetAlertService;

    @Autowired(required = false)
    public void setBudgetMonthSignal(BudgetMonthSignal budgetMonthSignal) {
        this.budgetMonthSignal = budgetMonthSignal;
    }

    @Autowired(required = false)
    public void setBudgetAlertService(BudgetAlertService budgetAlertService) {
        this.budgetAlertService = budgetAlertService;
    }

    private void signalBudgetMonth(UUID userId, LocalDate expenseDate) {
        if (budgetMonthSignal == null || expenseDate == null) {
            return;
        }
        budgetMonthSignal.monthChanged(userId, expenseDate.getMonthValue(), expenseDate.getYear());
    }

    private void evaluateBudgets(Collection<UUID> userIds, LocalDate... dates) {
        if (budgetAlertService == null || userIds == null || userIds.isEmpty()) {
            return;
        }
        for (UUID userId : userIds) {
            for (LocalDate date : dates) {
                signalBudgetMonth(userId, date);
            }
        }
        budgetAlertService.onSpendChanged(userIds, dates);
    }

    private Set<UUID> affectedUsers(UUID actor, List<ExpenseParticipant> previous, List<ResolvedShare> next) {
        Set<UUID> users = new LinkedHashSet<>();
        if (actor != null) {
            users.add(actor);
        }
        if (previous != null) {
            for (ExpenseParticipant participant : previous) {
                if (participant.getUserId() != null) {
                    users.add(participant.getUserId());
                }
            }
        }
        if (next != null) {
            for (ResolvedShare share : next) {
                if (share.userId() != null) {
                    users.add(share.userId());
                }
            }
        }
        return users;
    }

    public ExpenseCommandService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            ExpenseIdempotencyKeyRepository idempotencyKeyRepository,
            ExpenseAuditLogRepository auditLogRepository,
            ExpenseOutboxEventRepository outboxEventRepository,
            BudgetRepository budgetRepository,
            FriendshipRepository friendshipRepository,
            ExpenseReadService expenseReadService,
            ExpensesProperties properties,
            FriendsRateLimiter rateLimiter) {
        this(expenseRepository, participantRepository, idempotencyKeyRepository, auditLogRepository,
                outboxEventRepository, budgetRepository, friendshipRepository, expenseReadService,
                new DefaultExpenseSettlementPolicy(participantRepository), properties, rateLimiter, Clock.systemUTC());
    }

    public ExpenseCommandService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            ExpenseIdempotencyKeyRepository idempotencyKeyRepository,
            ExpenseAuditLogRepository auditLogRepository,
            ExpenseOutboxEventRepository outboxEventRepository,
            BudgetRepository budgetRepository,
            FriendshipRepository friendshipRepository,
            ExpenseReadService expenseReadService,
            ExpensesProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this(expenseRepository, participantRepository, idempotencyKeyRepository, auditLogRepository,
                outboxEventRepository, budgetRepository, friendshipRepository, expenseReadService,
                new DefaultExpenseSettlementPolicy(participantRepository), properties, rateLimiter, clock);
    }

    @Autowired
    public ExpenseCommandService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            ExpenseIdempotencyKeyRepository idempotencyKeyRepository,
            ExpenseAuditLogRepository auditLogRepository,
            ExpenseOutboxEventRepository outboxEventRepository,
            BudgetRepository budgetRepository,
            FriendshipRepository friendshipRepository,
            ExpenseReadService expenseReadService,
            ExpenseSettlementPolicy settlementPolicy,
            ExpensesProperties properties,
            FriendsRateLimiter rateLimiter,
            Clock clock) {
        this.expenseRepository = expenseRepository;
        this.participantRepository = participantRepository;
        this.idempotencyKeyRepository = idempotencyKeyRepository;
        this.auditLogRepository = auditLogRepository;
        this.outboxEventRepository = outboxEventRepository;
        this.budgetRepository = budgetRepository;
        this.friendshipRepository = friendshipRepository;
        this.expenseReadService = expenseReadService;
        this.settlementPolicy = settlementPolicy;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional
    public ExpenseItemDto createExpense(UUID userId, CreateExpenseRequest request, String idempotencyKey) {
        return createExpense(userId, request, idempotencyKey, BudgetPace.USER_ZONE);
    }

    @Transactional
    public ExpenseItemDto createExpense(UUID userId, CreateExpenseRequest request, String idempotencyKey, ZoneId userZone) {
        rateLimiter.checkAndConsume("expense_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        String trimmedName = normalizeName(request.name());
        long amountMinor = validateAmount(request.amountMinor());
        LocalDate expenseDate = validateDate(request.expenseDate(), userZone);
        String categoryId = validateCategory(userId, request.categoryId(), expenseDate, request.paymentMode(), userZone);
        List<ResolvedShare> resolvedShares = resolveSplitShares(userId, amountMinor, request.split());

        String normalizedKey = idempotencyKey != null && !idempotencyKey.isBlank() ? idempotencyKey.trim() : null;
        String requestHash = normalizedKey != null
                ? sha256(trimmedName + "|" + amountMinor + "|" + request.paymentMode() + "|" + categoryId + "|" + expenseDate + "|" + resolvedShares)
                : null;

        if (normalizedKey != null) {
            Optional<ExpenseIdempotencyKey> existingKey = idempotencyKeyRepository.findByUserIdAndIdempotencyKey(userId, normalizedKey);
            if (existingKey.isPresent() && existingKey.get().getExpiresAt().isAfter(Instant.now(clock))) {
                if (!existingKey.get().getRequestHash().equals(requestHash)) {
                    throw new ExpenseApiException(ExpenseErrorCode.IDEMPOTENCY_CONFLICT);
                }
                Expense existingExpense = expenseRepository.findByIdAndDeletedAtIsNull(existingKey.get().getExpenseId())
                        .orElseThrow(() -> new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_FOUND));
                List<ExpenseParticipant> existingParticipants = participantRepository.findByExpenseId(existingExpense.getId());
                return expenseReadService.toItemDto(userId, existingExpense, existingParticipants);
            }
        }

        boolean isSplit = !resolvedShares.isEmpty();
        Expense expense = new Expense(
                userId,
                trimmedName,
                amountMinor,
                properties.getDefaultCurrency(),
                request.paymentMode(),
                categoryId,
                expenseDate,
                isSplit
        );
        Expense saved = expenseRepository.saveAndFlush(expense);

        List<ExpenseParticipant> savedParticipants = new ArrayList<>();
        if (isSplit) {
            for (ResolvedShare share : resolvedShares) {
                ExpenseParticipant p = new ExpenseParticipant(
                        saved.getId(),
                        share.userId(),
                        share.shareMinor(),
                        share.userId().equals(userId) ? ParticipantRole.CREATOR : ParticipantRole.PARTICIPANT,
                        SettlementStatus.UNSETTLED
                );
                savedParticipants.add(participantRepository.save(p));
            }
        }

        if (normalizedKey != null) {
            idempotencyKeyRepository.save(new ExpenseIdempotencyKey(
                    normalizedKey,
                    userId,
                    requestHash,
                    saved.getId(),
                    Instant.now(clock).plus(properties.getIdempotencyTtlHours(), ChronoUnit.HOURS)
            ));
        }

        evaluateBudgets(affectedUsers(userId, savedParticipants, null), saved.getExpenseDate());

        String action = isSplit ? "SPLIT_EXPENSE_CREATED" : "EXPENSE_CREATED";
        auditLogRepository.save(new ExpenseAuditLog(
                saved.getId(),
                userId,
                action,
                "{\"amountMinor\":" + amountMinor + ",\"paymentMode\":\"" + request.paymentMode() + "\",\"categoryId\":\"" + categoryId + "\"}",
                MDC.get("requestId")
        ));

        if (isSplit) {
            outboxEventRepository.save(new ExpenseOutboxEvent(
                    "EXPENSE",
                    saved.getId(),
                    "SPLIT_EXPENSE_CREATED",
                    "{\"expenseId\":\"" + saved.getId() + "\",\"creatorUserId\":\"" + userId + "\",\"amountMinor\":" + amountMinor + "}"
            ));
        }

        return expenseReadService.toItemDto(userId, saved, savedParticipants);
    }

    @Transactional
    public ExpenseItemDto updateExpense(UUID userId, UUID expenseId, UpdateExpenseRequest request) {
        return updateExpense(userId, expenseId, request, BudgetPace.USER_ZONE);
    }

    @Transactional
    public ExpenseItemDto updateExpense(UUID userId, UUID expenseId, UpdateExpenseRequest request, ZoneId userZone) {
        rateLimiter.checkAndConsume("expense_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Expense expense = expenseRepository.findByIdAndDeletedAtIsNull(expenseId)
                .orElseThrow(() -> new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_FOUND));

        if (!expense.getCreatorUserId().equals(userId)) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_OWNER);
        }

        if (request.version() != null && !request.version().equals(expense.getVersion())) {
            throw new ExpenseApiException(ExpenseErrorCode.VERSION_CONFLICT);
        }

        if (expense.isSplit() && settlementPolicy.hasSettledShares(expenseId)) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_HAS_SETTLEMENTS);
        }

        String trimmedName = normalizeName(request.name());
        long amountMinor = validateAmount(request.amountMinor());
        LocalDate expenseDate = validateDate(request.expenseDate(), userZone);
        String categoryId = validateCategory(userId, request.categoryId(), expenseDate, request.paymentMode(), userZone);
        List<ResolvedShare> resolvedShares = resolveSplitShares(userId, amountMinor, request.split());

        boolean wasSplit = expense.isSplit();
        boolean isSplit = !resolvedShares.isEmpty();
        LocalDate previousDate = expense.getExpenseDate();
        List<ExpenseParticipant> previousParticipants = participantRepository.findByExpenseId(expenseId);

        expense.setName(trimmedName);
        expense.setAmountMinor(amountMinor);
        expense.setPaymentMode(request.paymentMode());
        expense.setCategoryId(categoryId);
        expense.setExpenseDate(expenseDate);
        expense.setSplit(isSplit);
        if (expense.getVersion() != null) {
            expense.setVersion(expense.getVersion() + 1L);
        }

        Expense saved = expenseRepository.saveAndFlush(expense);

        participantRepository.deleteByExpenseId(expenseId);
        List<ExpenseParticipant> savedParticipants = new ArrayList<>();
        if (isSplit) {
            for (ResolvedShare share : resolvedShares) {
                ExpenseParticipant p = new ExpenseParticipant(
                        saved.getId(),
                        share.userId(),
                        share.shareMinor(),
                        share.userId().equals(userId) ? ParticipantRole.CREATOR : ParticipantRole.PARTICIPANT,
                        SettlementStatus.UNSETTLED
                );
                savedParticipants.add(participantRepository.save(p));
            }
        }

        String action = isSplit || wasSplit ? "SPLIT_EXPENSE_UPDATED" : "EXPENSE_UPDATED";
        auditLogRepository.save(new ExpenseAuditLog(
                saved.getId(),
                userId,
                action,
                "{\"amountMinor\":" + amountMinor + ",\"paymentMode\":\"" + request.paymentMode() + "\",\"categoryId\":\"" + categoryId + "\"}",
                MDC.get("requestId")
        ));

        evaluateBudgets(affectedUsers(userId, previousParticipants, resolvedShares), previousDate, saved.getExpenseDate());

        if (isSplit || wasSplit) {
            outboxEventRepository.save(new ExpenseOutboxEvent(
                    "EXPENSE",
                    saved.getId(),
                    "SPLIT_EXPENSE_UPDATED",
                    "{\"expenseId\":\"" + saved.getId() + "\",\"creatorUserId\":\"" + userId + "\",\"amountMinor\":" + amountMinor + "}"
            ));
        }

        return expenseReadService.toItemDto(userId, saved, savedParticipants);
    }

    @Transactional
    public void deleteExpense(UUID userId, UUID expenseId) {
        rateLimiter.checkAndConsume("expense_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_FOUND));

        if (!expense.getCreatorUserId().equals(userId)) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_OWNER);
        }

        if (expense.isDeleted()) {
            return;
        }

        if (expense.isSplit() && settlementPolicy.hasSettledShares(expenseId)) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_HAS_SETTLEMENTS);
        }

        List<ExpenseParticipant> participants = participantRepository.findByExpenseId(expenseId);
        expense.setDeletedAt(Instant.now(clock));
        expenseRepository.saveAndFlush(expense);
        evaluateBudgets(affectedUsers(userId, participants, null), expense.getExpenseDate());

        auditLogRepository.save(new ExpenseAuditLog(
                expense.getId(),
                userId,
                "EXPENSE_DELETED",
                "{\"split\":" + expense.isSplit() + "}",
                MDC.get("requestId")
        ));

        if (expense.isSplit()) {
            outboxEventRepository.save(new ExpenseOutboxEvent(
                    "EXPENSE",
                    expense.getId(),
                    "SPLIT_EXPENSE_DELETED",
                    "{\"expenseId\":\"" + expense.getId() + "\",\"creatorUserId\":\"" + userId + "\"}"
            ));
        }
    }

    @Transactional
    public void restoreExpense(UUID userId, UUID expenseId) {
        rateLimiter.checkAndConsume("expense_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Expense expense = expenseRepository.findById(expenseId)
                .orElseThrow(() -> new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_FOUND));
        if (!expense.getCreatorUserId().equals(userId)) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_OWNER);
        }
        if (!expense.isDeleted()) {
            return;
        }
        List<ExpenseParticipant> participants = participantRepository.findByExpenseId(expenseId);
        expense.setDeletedAt(null);
        expenseRepository.saveAndFlush(expense);
        evaluateBudgets(affectedUsers(userId, participants, null), expense.getExpenseDate());
        auditLogRepository.save(new ExpenseAuditLog(
                expense.getId(),
                userId,
                "EXPENSE_RESTORED",
                "{\"split\":" + expense.isSplit() + "}",
                MDC.get("requestId")
        ));
    }

    protected String normalizeName(String rawName) {
        if (rawName == null || rawName.trim().isEmpty()) {
            throw new ExpenseApiException(ExpenseErrorCode.VALIDATION_ERROR, "name is required");
        }
        String trimmed = rawName.trim();
        if (trimmed.length() > 120) {
            throw new ExpenseApiException(ExpenseErrorCode.VALIDATION_ERROR, "name must not exceed 120 characters");
        }
        return trimmed;
    }

    protected long validateAmount(Long amountMinor) {
        if (amountMinor == null || amountMinor < properties.getMinAmountMinor() || amountMinor > properties.getMaxAmountMinor()) {
            throw new ExpenseApiException(
                    ExpenseErrorCode.VALIDATION_ERROR,
                    "amountMinor must be between " + properties.getMinAmountMinor() + " and " + properties.getMaxAmountMinor());
        }
        return amountMinor;
    }

    protected LocalDate validateDate(LocalDate expenseDate) {
        return validateDate(expenseDate, BudgetPace.USER_ZONE);
    }

    protected LocalDate validateDate(LocalDate expenseDate, ZoneId userZone) {
        LocalDate today = BudgetPace.today(clock, userZone);
        LocalDate resolved = expenseDate != null ? expenseDate : today;
        if (resolved.isAfter(today)) {
            throw new ExpenseApiException(ExpenseErrorCode.FUTURE_DATE_NOT_ALLOWED);
        }
        return resolved;
    }

    protected String validateCategory(UUID userId, String rawCategoryId, LocalDate expenseDate) {
        return validateCategory(userId, rawCategoryId, expenseDate, PaymentMode.CASH, BudgetPace.USER_ZONE);
    }

    protected String validateCategory(UUID userId, String rawCategoryId, LocalDate expenseDate, PaymentMode paymentMode) {
        return validateCategory(userId, rawCategoryId, expenseDate, paymentMode, BudgetPace.USER_ZONE);
    }

    protected String validateCategory(UUID userId, String rawCategoryId, LocalDate expenseDate, PaymentMode paymentMode, ZoneId userZone) {
        if (rawCategoryId == null || rawCategoryId.trim().isEmpty() || "others".equalsIgnoreCase(rawCategoryId.trim())) {
            return "others";
        }
        String trimmed = rawCategoryId.trim();
        YearMonth targetMonth = YearMonth.from(expenseDate);
        YearMonth currentMonth = YearMonth.from(BudgetPace.today(clock, userZone));
        List<Budget> userBudgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(
                userId, expenseDate.getYear(), expenseDate.getMonthValue());
        Optional<Budget> matched = userBudgets.stream()
                .filter(b -> b.getCategoryId().equalsIgnoreCase(trimmed))
                .findFirst();
        if (matched.isPresent()) {
            return matched.get().getCategoryId();
        }

        if (targetMonth.isBefore(currentMonth)) {
            BudgetSource preferredSource = properties.resolveBudgetSource(paymentMode);
            List<Budget> recurringBudgets = budgetRepository
                    .findByUserIdAndCarryForwardTrueOrderByYearDescMonthDescCreatedAtAscIdAsc(userId);
            Optional<Budget> templateOpt = recurringBudgets.stream()
                    .filter(b -> b.getCategoryId().equalsIgnoreCase(trimmed))
                    .sorted(Comparator
                            .comparing((Budget b) -> b.getSource() == preferredSource ? 0 : 1)
                            .thenComparing(b -> YearMonth.of(b.getYear(), b.getMonth()).isAfter(currentMonth) ? 1 : 0))
                    .findFirst();
            if (templateOpt.isPresent()) {
                Budget template = templateOpt.get();
                UUID originalId = template.getOriginalBudgetId() != null ? template.getOriginalBudgetId() : template.getId();
                Budget opened = new Budget(
                        userId,
                        template.getName(),
                        template.getCategoryId(),
                        template.getIconId(),
                        template.getAmountMinor(),
                        template.getCurrency(),
                        template.getSource(),
                        expenseDate.getMonthValue(),
                        expenseDate.getYear(),
                        true,
                        originalId
                );
                budgetRepository.saveAndFlush(opened);
                return template.getCategoryId();
            }
        }

        throw new ExpenseApiException(ExpenseErrorCode.INVALID_CATEGORY);
    }

    protected List<ResolvedShare> resolveSplitShares(UUID creatorUserId, long amountMinor, ExpenseSplitRequest split) {
        if (split == null) {
            return List.of();
        }
        List<SplitParticipantRequest> rawParticipants = split.participants();
        if (rawParticipants == null || rawParticipants.size() < 2) {
            throw new ExpenseApiException(
                    ExpenseErrorCode.VALIDATION_ERROR,
                    "Split expense requires at least 2 participants including the creator");
        }

        Set<UUID> seen = new LinkedHashSet<>();
        for (SplitParticipantRequest p : rawParticipants) {
            if (!seen.add(p.userId())) {
                throw new ExpenseApiException(ExpenseErrorCode.DUPLICATE_PARTICIPANT);
            }
        }
        if (!seen.contains(creatorUserId)) {
            throw new ExpenseApiException(ExpenseErrorCode.CREATOR_MUST_BE_PARTICIPANT);
        }

        for (UUID participantId : seen) {
            if (!participantId.equals(creatorUserId)) {
                Optional<Friendship> friendship = friendshipRepository.findBetween(creatorUserId, participantId);
                if (friendship.isEmpty() || friendship.get().getStatus() != FriendshipStatus.ACCEPTED) {
                    throw new ExpenseApiException(ExpenseErrorCode.INVALID_PARTICIPANT);
                }
            }
        }

        List<ResolvedShare> resolved = new ArrayList<>(rawParticipants.size());
        if (split.splitType() == SplitType.EQUAL) {
            int count = rawParticipants.size();
            long base = amountMinor / count;
            long remainder = amountMinor % count;
            for (int i = 0; i < count; i++) {
                long share = base + (i < remainder ? 1L : 0L);
                resolved.add(new ResolvedShare(rawParticipants.get(i).userId(), share));
            }
        } else {
            long sum = 0L;
            for (SplitParticipantRequest p : rawParticipants) {
                if (p.shareMinor() == null || p.shareMinor() < 0L) {
                    throw new ExpenseApiException(ExpenseErrorCode.SPLIT_TOTAL_MISMATCH);
                }
                sum += p.shareMinor();
                resolved.add(new ResolvedShare(p.userId(), p.shareMinor()));
            }
            if (sum != amountMinor) {
                throw new ExpenseApiException(
                        ExpenseErrorCode.SPLIT_TOTAL_MISMATCH,
                        "Split shares sum (" + sum + ") does not match expense amount (" + amountMinor + ")");
            }
        }
        return resolved;
    }

    private String sha256(String input) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hash = digest.digest(input.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hash);
        } catch (Exception ex) {
            throw new IllegalStateException("SHA-256 unavailable", ex);
        }
    }

    protected record ResolvedShare(UUID userId, long shareMinor) {
    }
}
