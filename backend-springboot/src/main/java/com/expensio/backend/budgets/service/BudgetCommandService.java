package com.expensio.backend.budgets.service;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetAuditLog;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.dto.BudgetItemDto;
import com.expensio.backend.budgets.dto.CreateBudgetRequest;
import com.expensio.backend.budgets.dto.UpdateBudgetRequest;
import com.expensio.backend.budgets.exception.BudgetApiException;
import com.expensio.backend.budgets.exception.BudgetErrorCode;
import com.expensio.backend.budgets.policy.BudgetExpenseProvider;
import com.expensio.backend.budgets.realtime.BudgetMonthSignal;
import com.expensio.backend.budgets.repository.BudgetAuditLogRepository;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.user.UserRepository;
import org.slf4j.MDC;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.Locale;
import java.util.Map;
import java.util.UUID;

@Service
public class BudgetCommandService {

    private final UserRepository userRepository;
    private final BudgetRepository budgetRepository;
    private final BudgetAuditLogRepository auditLogRepository;
    private final BudgetSourceService budgetSourceService;
    private final BudgetExpenseProvider expenseProvider;
    private final BudgetReadService budgetReadService;
    private final BudgetsProperties properties;
    private final FriendsRateLimiter rateLimiter;
    private BudgetMonthSignal budgetMonthSignal;
    private BudgetAlertService budgetAlertService;

    @Autowired(required = false)
    public void setBudgetAlertService(BudgetAlertService budgetAlertService) {
        this.budgetAlertService = budgetAlertService;
    }

    private void evaluateMonth(UUID userId, int month, int year) {
        if (budgetAlertService == null) {
            return;
        }
        budgetAlertService.evaluateUserMonth(userId, year, month);
    }

    public BudgetCommandService(
            UserRepository userRepository,
            BudgetRepository budgetRepository,
            BudgetAuditLogRepository auditLogRepository,
            BudgetSourceService budgetSourceService,
            BudgetExpenseProvider expenseProvider,
            BudgetReadService budgetReadService,
            BudgetsProperties properties) {
        this(userRepository, budgetRepository, auditLogRepository, budgetSourceService,
                expenseProvider, budgetReadService, properties, new FriendsRateLimiter());
    }

    @Autowired
    public BudgetCommandService(
            UserRepository userRepository,
            BudgetRepository budgetRepository,
            BudgetAuditLogRepository auditLogRepository,
            BudgetSourceService budgetSourceService,
            BudgetExpenseProvider expenseProvider,
            BudgetReadService budgetReadService,
            BudgetsProperties properties,
            FriendsRateLimiter rateLimiter) {
        this.userRepository = userRepository;
        this.budgetRepository = budgetRepository;
        this.auditLogRepository = auditLogRepository;
        this.budgetSourceService = budgetSourceService;
        this.expenseProvider = expenseProvider;
        this.budgetReadService = budgetReadService;
        this.properties = properties;
        this.rateLimiter = rateLimiter;
    }

    @Autowired(required = false)
    public void setBudgetMonthSignal(BudgetMonthSignal budgetMonthSignal) {
        this.budgetMonthSignal = budgetMonthSignal;
    }

    private void signal(UUID userId, int month, int year) {
        if (budgetMonthSignal != null) {
            budgetMonthSignal.monthChanged(userId, month, year);
        }
    }

    @Transactional
    public BudgetItemDto createBudget(UUID userId, CreateBudgetRequest request) {
        rateLimiter.checkAndConsume("budget_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.SOURCE_UNAVAILABLE));

        BudgetReadService.validatePeriod(request.month(), request.year());
        String normalizedName = normalizeAndValidateName(request.name());
        String normalizedCategory = normalizeAndValidateCategory(request.categoryId(), normalizedName);
        String iconId = resolveAndValidateIcon(request.iconId());

        if (budgetRepository.existsDuplicateInPeriod(
                userId, normalizedCategory, request.source(), request.year(), request.month(), null)) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_EXISTS);
        }

        String currency = validateAvailableFunds(
                userId, request.source(), request.year(), request.month(), request.amountMinor(), null);

        Budget saved;
        try {
            saved = budgetRepository.saveAndFlush(new Budget(
                    userId,
                    normalizedName,
                    normalizedCategory,
                    iconId,
                    request.amountMinor(),
                    currency,
                    request.source(),
                    request.month(),
                    request.year(),
                    Boolean.TRUE.equals(request.carryForward()),
                    null
            ));
        } catch (DataIntegrityViolationException ex) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_EXISTS);
        }

        writeAuditLog(userId, "BUDGET_CREATED", saved.getId(),
                "source=" + saved.getSource() + ",amountMinor=" + saved.getAmountMinor()
                        + ",period=" + saved.getYear() + "-" + saved.getMonth());
        signal(userId, saved.getMonth(), saved.getYear());
        evaluateMonth(userId, saved.getMonth(), saved.getYear());

        long spent = expenseProvider.getSpentMinorByBudget(userId, saved.getYear(), saved.getMonth())
                .getOrDefault(saved.getId(), 0L);
        return budgetReadService.toBudgetItemDto(saved, spent);
    }

    @Transactional
    public BudgetItemDto updateBudget(UUID userId, UUID budgetId, UpdateBudgetRequest request) {
        rateLimiter.checkAndConsume("budget_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        userRepository.findByIdForUpdate(userId)
                .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.SOURCE_UNAVAILABLE));

        Budget budget = budgetRepository.findByIdForUpdate(budgetId)
                .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND));

        if (!budget.getUserId().equals(userId)) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND);
        }

        String newName = request.name() != null ? normalizeAndValidateName(request.name()) : budget.getName();
        String newCategory = request.categoryId() != null
                ? normalizeAndValidateCategory(request.categoryId(), newName)
                : budget.getCategoryId();
        String newIcon = request.iconId() != null ? resolveAndValidateIcon(request.iconId()) : budget.getIconId();
        long newAmount = request.amountMinor() != null ? request.amountMinor() : budget.getAmountMinor();
        BudgetSource newSource = request.source() != null ? request.source() : budget.getSource();
        boolean newCarryForward = request.carryForward() != null ? request.carryForward() : budget.isCarryForward();

        if (budgetRepository.existsDuplicateInPeriod(
                userId, newCategory, newSource, budget.getYear(), budget.getMonth(), budgetId)) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_EXISTS);
        }

        String currency = validateAvailableFunds(
                userId, newSource, budget.getYear(), budget.getMonth(), newAmount, budgetId);

        budget.setName(newName);
        budget.setCategoryId(newCategory);
        budget.setIconId(newIcon);
        budget.setAmountMinor(newAmount);
        budget.setCurrency(currency);
        budget.setSource(newSource);
        budget.setCarryForward(newCarryForward);

        Budget saved;
        try {
            saved = budgetRepository.saveAndFlush(budget);
        } catch (DataIntegrityViolationException ex) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_EXISTS);
        }

        writeAuditLog(userId, "BUDGET_UPDATED", saved.getId(),
                "source=" + saved.getSource() + ",amountMinor=" + saved.getAmountMinor());
        signal(userId, saved.getMonth(), saved.getYear());
        evaluateMonth(userId, saved.getMonth(), saved.getYear());

        long spent = expenseProvider.getSpentMinorByBudget(userId, saved.getYear(), saved.getMonth())
                .getOrDefault(saved.getId(), 0L);
        return budgetReadService.toBudgetItemDto(saved, spent);
    }

    @Transactional
    public void deleteBudget(UUID userId, UUID budgetId) {
        rateLimiter.checkAndConsume("budget_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        Budget budget = budgetRepository.findByIdForUpdate(budgetId)
                .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND));

        if (!budget.getUserId().equals(userId)) {
            throw new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND);
        }

        budgetRepository.delete(budget);
        budgetRepository.flush();

        writeAuditLog(userId, "BUDGET_DELETED", budgetId,
                "source=" + budget.getSource() + ",period=" + budget.getYear() + "-" + budget.getMonth());
        signal(userId, budget.getMonth(), budget.getYear());
    }

    @Transactional
    public void assignParticipantShare(UUID userId, UUID expenseId, UUID budgetId) {
        rateLimiter.checkAndConsume("budget_mutation", userId.toString(), properties.getMutationsPerMinute(), 60);

        if (budgetId != null) {
            Budget budget = budgetRepository.findById(budgetId)
                    .orElseThrow(() -> new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND));
            if (!budget.getUserId().equals(userId)) {
                throw new BudgetApiException(BudgetErrorCode.BUDGET_NOT_FOUND);
            }
        }

        boolean updated = expenseProvider.assignParticipantShareToBudget(userId, expenseId, budgetId);
        if (!updated) {
            throw new BudgetApiException(BudgetErrorCode.VALIDATION_ERROR, "Expense share not found for participant");
        }

        writeAuditLog(userId, "PARTICIPANT_SHARE_ASSIGNED", expenseId, "budgetId=" + budgetId);
        if (budgetId != null) {
            budgetRepository.findById(budgetId).ifPresent(budget -> {
                signal(userId, budget.getMonth(), budget.getYear());
                evaluateMonth(userId, budget.getMonth(), budget.getYear());
            });
        }
    }

    private String validateAvailableFunds(
            UUID userId,
            BudgetSource source,
            int year,
            int month,
            long requestedAmountMinor,
            UUID excludeBudgetId) {

        BudgetSourceService.SourceBalance balance = budgetSourceService.getSourceBalance(userId, source);
        long allocated = budgetRepository.sumAllocatedMinorBySourceAndPeriod(userId, source, year, month, excludeBudgetId);
        long unallocatedExpenses = Math.max(0L,
                expenseProvider.getUnallocatedSpentMinorBySource(userId, year, month, source));
        long available = balance.totalMinor() - allocated - unallocatedExpenses;

        if (requestedAmountMinor > available) {
            throw new BudgetApiException(
                    BudgetErrorCode.INSUFFICIENT_SOURCE_FUNDS,
                    "Amount exceeds available " + source + " funds; only " + Math.max(0L, available) + " minor units available",
                    Map.of("amountMinor", "exceeds available funds (" + Math.max(0L, available) + ")")
            );
        }
        return balance.currency();
    }

    private String normalizeAndValidateName(String rawName) {
        String normalized = rawName == null ? "" : rawName.trim();
        if (normalized.isEmpty() || normalized.length() > 100 || normalized.chars().anyMatch(Character::isISOControl)) {
            throw new BudgetApiException(
                    BudgetErrorCode.VALIDATION_ERROR,
                    "Budget name must be 1 to 100 printable characters",
                    Map.of("name", "must be 1 to 100 printable characters")
            );
        }
        if (isReservedCategory(normalized)) {
            throw new BudgetApiException(BudgetErrorCode.RESERVED_CATEGORY);
        }
        return normalized;
    }

    private String normalizeAndValidateCategory(String rawCategoryId, String fallbackName) {
        String candidate = (rawCategoryId == null || rawCategoryId.isBlank())
                ? fallbackName.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9]+", "_")
                : rawCategoryId.trim().toLowerCase(Locale.ROOT);
        if (candidate.isEmpty() || candidate.length() > 64) {
            throw new BudgetApiException(
                    BudgetErrorCode.VALIDATION_ERROR,
                    "categoryId must be 1 to 64 characters",
                    Map.of("categoryId", "invalid length")
            );
        }
        if (isReservedCategory(candidate)) {
            throw new BudgetApiException(BudgetErrorCode.RESERVED_CATEGORY);
        }
        return candidate;
    }

    private boolean isReservedCategory(String value) {
        String lower = value.trim().toLowerCase(Locale.ROOT);
        return properties.getReservedCategories().stream()
                .anyMatch(reserved -> reserved.equalsIgnoreCase(lower));
    }

    private String resolveAndValidateIcon(String rawIconId) {
        if (rawIconId == null || rawIconId.isBlank()) {
            return properties.getDefaultIconId();
        }
        String trimmed = rawIconId.trim();
        if (!properties.getIconAllowlist().contains(trimmed)) {
            throw new BudgetApiException(
                    BudgetErrorCode.INVALID_ICON,
                    "Icon ID is not in the allowed list",
                    Map.of("iconId", "must be an allowlisted icon ID")
            );
        }
        return trimmed;
    }

    private void writeAuditLog(UUID userId, String action, UUID budgetId, String metadata) {
        auditLogRepository.save(new BudgetAuditLog(userId, action, budgetId, metadata, MDC.get("requestId")));
    }
}
