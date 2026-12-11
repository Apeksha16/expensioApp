package com.expensio.backend.expenses.service;

import com.expensio.backend.budgets.config.BudgetsProperties;
import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.ExpenseParticipant;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.domain.SplitType;
import com.expensio.backend.expenses.dto.*;
import com.expensio.backend.expenses.exception.ExpenseApiException;
import com.expensio.backend.expenses.exception.ExpenseErrorCode;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.friends.domain.GuestProfile;
import com.expensio.backend.friends.repository.GuestRepository;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.util.*;
import java.util.function.Function;
import java.util.stream.Collectors;

@Service
public class ExpenseReadService {

    private final ExpenseRepository expenseRepository;
    private final ExpenseParticipantRepository participantRepository;
    private final BudgetRepository budgetRepository;
    private final UserRepository userRepository;
    private final GuestRepository guestRepository;
    private final ExpensesProperties expensesProperties;
    private final BudgetsProperties budgetsProperties;
    private final Clock clock;

    public ExpenseReadService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            BudgetRepository budgetRepository,
            UserRepository userRepository,
            ExpensesProperties expensesProperties,
            BudgetsProperties budgetsProperties) {
        this(expenseRepository, participantRepository, budgetRepository, userRepository, null,
                expensesProperties, budgetsProperties, Clock.systemUTC());
    }

    public ExpenseReadService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            BudgetRepository budgetRepository,
            UserRepository userRepository,
            ExpensesProperties expensesProperties,
            BudgetsProperties budgetsProperties,
            Clock clock) {
        this(expenseRepository, participantRepository, budgetRepository, userRepository, null,
                expensesProperties, budgetsProperties, clock);
    }

    @Autowired
    public ExpenseReadService(
            ExpenseRepository expenseRepository,
            ExpenseParticipantRepository participantRepository,
            BudgetRepository budgetRepository,
            UserRepository userRepository,
            GuestRepository guestRepository,
            ExpensesProperties expensesProperties,
            BudgetsProperties budgetsProperties,
            Clock clock) {
        this.expenseRepository = expenseRepository;
        this.participantRepository = participantRepository;
        this.budgetRepository = budgetRepository;
        this.userRepository = userRepository;
        this.guestRepository = guestRepository;
        this.expensesProperties = expensesProperties;
        this.budgetsProperties = budgetsProperties;
        this.clock = clock != null ? clock : Clock.systemUTC();
    }

    @Transactional(readOnly = true)
    public ExpenseListResponse listExpenses(UUID userId, String monthParam, String cursorParam, Integer limitParam) {
        YearMonth ym = parseYearMonth(monthParam);
        int limit = resolveLimit(limitParam);
        LocalDate startDate = ym.atDay(1);
        LocalDate endDate = ym.atEndOfMonth();

        PageRequest pageRequest = PageRequest.of(0, limit + 1);
        List<Expense> fetched;
        if (cursorParam == null || cursorParam.isBlank()) {
            fetched = expenseRepository.findVisibleForMonthFirstPage(userId, startDate, endDate, pageRequest);
        } else {
            CursorParts cursor = decodeCursor(cursorParam);
            fetched = expenseRepository.findVisibleForMonthAfterCursor(
                    userId, startDate, endDate, cursor.expenseDate(), cursor.createdAt(), cursor.id(), pageRequest);
        }

        boolean hasMore = fetched.size() > limit;
        List<Expense> page = hasMore ? fetched.subList(0, limit) : fetched;
        String nextCursor = hasMore && !page.isEmpty() ? encodeCursor(page.get(page.size() - 1)) : null;

        List<ExpenseItemDto> items = mapExpenses(userId, ym, page);
        return new ExpenseListResponse(ym.toString(), items, nextCursor, hasMore);
    }

    @Transactional(readOnly = true)
    public ExpenseSummaryResponse getMonthlySummary(UUID userId, String monthParam) {
        YearMonth ym = parseYearMonth(monthParam);
        List<Expense> expenses = expenseRepository.findAllVisibleForMonth(userId, ym.atDay(1), ym.atEndOfMonth());
        if (expenses.isEmpty()) {
            return new ExpenseSummaryResponse(ym.toString(), 0L, expensesProperties.getDefaultCurrency(), 0L);
        }

        List<UUID> splitIds = expenses.stream().filter(Expense::isSplit).map(Expense::getId).toList();
        Map<UUID, Long> userShares = new HashMap<>();
        if (!splitIds.isEmpty()) {
            for (ExpenseParticipant p : participantRepository.findByExpenseIdIn(splitIds)) {
                if (p.getUserId().equals(userId)) {
                    userShares.put(p.getExpenseId(), p.getShareMinor());
                }
            }
        }

        long totalMinor = 0L;
        for (Expense e : expenses) {
            totalMinor += e.isSplit() ? userShares.getOrDefault(e.getId(), 0L) : e.getAmountMinor();
        }
        String currency = expenses.get(0).getCurrency() != null
                ? expenses.get(0).getCurrency()
                : expensesProperties.getDefaultCurrency();
        return new ExpenseSummaryResponse(ym.toString(), totalMinor, currency, expenses.size());
    }

    @Transactional(readOnly = true)
    public ExpenseItemDto getExpense(UUID userId, UUID expenseId) {
        Expense expense = expenseRepository.findByIdAndDeletedAtIsNull(expenseId)
                .orElseThrow(() -> new ExpenseApiException(ExpenseErrorCode.EXPENSE_NOT_FOUND));

        List<ExpenseParticipant> participants = participantRepository.findByExpenseId(expenseId);
        boolean isCreator = expense.getCreatorUserId().equals(userId);
        boolean isParticipant = participants.stream().anyMatch(p -> p.getUserId().equals(userId));
        if (!isCreator && !isParticipant) {
            throw new ExpenseApiException(ExpenseErrorCode.EXPENSE_ACCESS_DENIED);
        }

        YearMonth ym = YearMonth.from(expense.getExpenseDate());
        return mapExpenses(userId, ym, List.of(expense)).get(0);
    }

    @Transactional(readOnly = true)
    public ExpenseCategoriesResponse getCategories(UUID userId, String monthParam) {
        return getCategories(userId, monthParam, BudgetPace.USER_ZONE);
    }

    @Transactional(readOnly = true)
    public ExpenseCategoriesResponse getCategories(UUID userId, String monthParam, ZoneId userZone) {
        YearMonth ym = parseYearMonth(monthParam);
        YearMonth currentMonth = YearMonth.from(BudgetPace.today(clock, userZone));
        List<Budget> budgets = budgetRepository.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(
                userId, ym.getYear(), ym.getMonthValue());

        Map<String, ExpenseCategoryDto> deduped = new LinkedHashMap<>();
        if (ym.isBefore(currentMonth)) {
            for (Budget b : budgets) {
                if (!b.isCarryForward()) {
                    continue;
                }
                String key = b.getCategoryId().toLowerCase(Locale.ROOT);
                deduped.putIfAbsent(key, new ExpenseCategoryDto(
                        b.getCategoryId(),
                        b.getName(),
                        b.getIconId(),
                        b.getSource(),
                        false
                ));
            }

            List<Budget> recurringBudgets = budgetRepository
                    .findByUserIdAndCarryForwardTrueOrderByYearDescMonthDescCreatedAtAscIdAsc(userId);
            // Prefer recurring templates from <= currentMonth before future copies.
            recurringBudgets.stream()
                    .filter(b -> !YearMonth.of(b.getYear(), b.getMonth()).isAfter(currentMonth))
                    .forEach(b -> {
                        String key = b.getCategoryId().toLowerCase(Locale.ROOT);
                        deduped.putIfAbsent(key, new ExpenseCategoryDto(
                                b.getCategoryId(),
                                b.getName(),
                                b.getIconId(),
                                b.getSource(),
                                false
                        ));
                    });
            for (Budget b : recurringBudgets) {
                String key = b.getCategoryId().toLowerCase(Locale.ROOT);
                deduped.putIfAbsent(key, new ExpenseCategoryDto(
                        b.getCategoryId(),
                        b.getName(),
                        b.getIconId(),
                        b.getSource(),
                        false
                ));
            }
            return new ExpenseCategoriesResponse(ym.toString(), List.copyOf(deduped.values()));
        }

        for (Budget b : budgets) {
            String key = b.getCategoryId().toLowerCase(Locale.ROOT);
            deduped.putIfAbsent(key, new ExpenseCategoryDto(
                    b.getCategoryId(),
                    b.getName(),
                    b.getIconId(),
                    b.getSource(),
                    false
            ));
        }

        deduped.putIfAbsent("others", new ExpenseCategoryDto(
                "others",
                "Others",
                budgetsProperties.getDefaultIconId(),
                null,
                true
        ));

        return new ExpenseCategoriesResponse(ym.toString(), List.copyOf(deduped.values()));
    }

    public ExpenseConfigResponse getConfig() {
        return new ExpenseConfigResponse(
                List.of(PaymentMode.values()),
                expensesProperties.getPaymentModeToSource(),
                expensesProperties.getMinAmountMinor(),
                expensesProperties.getMaxAmountMinor(),
                expensesProperties.getDefaultCurrency(),
                List.of(SplitType.values()),
                expensesProperties.getDefaultPageLimit(),
                expensesProperties.getMaxPageLimit()
        );
    }

    public ExpenseItemDto toItemDto(UUID viewerUserId, Expense expense, List<ExpenseParticipant> participants) {
        YearMonth ym = YearMonth.from(expense.getExpenseDate());
        Map<String, Budget> budgetByCategory = budgetRepository
                .findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(viewerUserId, ym.getYear(), ym.getMonthValue())
                .stream()
                .collect(Collectors.toMap(
                        b -> b.getCategoryId().toLowerCase(Locale.ROOT),
                        Function.identity(),
                        (first, second) -> first
                ));

        Set<UUID> userIds = new HashSet<>();
        userIds.add(expense.getCreatorUserId());
        for (ExpenseParticipant p : participants) {
            userIds.add(p.getUserId());
        }
        Map<UUID, User> usersById = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Map<UUID, GuestProfile> guestsById = guestRepository != null
                ? guestRepository.findAllById(userIds).stream().collect(Collectors.toMap(GuestProfile::getId, Function.identity()))
                : Map.of();

        return buildItemDto(viewerUserId, expense, participants, budgetByCategory, usersById, guestsById);
    }

    private List<ExpenseItemDto> mapExpenses(UUID viewerUserId, YearMonth ym, List<Expense> expenses) {
        if (expenses.isEmpty()) {
            return List.of();
        }

        List<UUID> expenseIds = expenses.stream().map(Expense::getId).toList();
        Map<UUID, List<ExpenseParticipant>> participantsByExpense = participantRepository.findByExpenseIdIn(expenseIds)
                .stream()
                .collect(Collectors.groupingBy(ExpenseParticipant::getExpenseId));

        Map<String, Budget> budgetByCategory = budgetRepository
                .findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(viewerUserId, ym.getYear(), ym.getMonthValue())
                .stream()
                .collect(Collectors.toMap(
                        b -> b.getCategoryId().toLowerCase(Locale.ROOT),
                        Function.identity(),
                        (first, second) -> first
                ));

        Set<UUID> userIds = new HashSet<>();
        for (Expense e : expenses) {
            userIds.add(e.getCreatorUserId());
        }
        participantsByExpense.values().forEach(list -> list.forEach(p -> userIds.add(p.getUserId())));
        Map<UUID, User> usersById = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, Function.identity()));
        Map<UUID, GuestProfile> guestsById = guestRepository != null
                ? guestRepository.findAllById(userIds).stream().collect(Collectors.toMap(GuestProfile::getId, Function.identity()))
                : Map.of();

        return expenses.stream()
                .map(e -> buildItemDto(
                        viewerUserId,
                        e,
                        participantsByExpense.getOrDefault(e.getId(), List.of()),
                        budgetByCategory,
                        usersById,
                        guestsById))
                .toList();
    }

    private ExpenseItemDto buildItemDto(
            UUID viewerUserId,
            Expense expense,
            List<ExpenseParticipant> participants,
            Map<String, Budget> budgetByCategory,
            Map<UUID, User> usersById,
            Map<UUID, GuestProfile> guestsById) {
        boolean isCreator = expense.getCreatorUserId().equals(viewerUserId);
        long userShareMinor = expense.isSplit()
                ? participants.stream()
                        .filter(p -> p.getUserId().equals(viewerUserId))
                        .mapToLong(ExpenseParticipant::getShareMinor)
                        .findFirst()
                        .orElse(0L)
                : expense.getAmountMinor();

        String categoryId = isCreator ? expense.getCategoryId() : "others";
        Budget matchedBudget = isCreator
                ? budgetByCategory.get(categoryId.toLowerCase(Locale.ROOT))
                : null;
        String categoryName = matchedBudget != null
                ? matchedBudget.getName()
                : ("others".equalsIgnoreCase(categoryId) ? "Others" : categoryId);
        // The icon stays with the expense category. A later budget icon edit must not rewrite it.
        String iconId = categoryId != null && !categoryId.isBlank()
                ? categoryId.toLowerCase(Locale.ROOT)
                : budgetsProperties.getDefaultIconId();

        User creator = usersById.get(expense.getCreatorUserId());
        String creatorName = creator != null && creator.getName() != null
                ? creator.getName()
                : "User";

        List<ExpenseParticipantDto> participantDtos = participants.stream()
                .map(p -> {
                    User u = usersById.get(p.getUserId());
                    GuestProfile g = guestsById.get(p.getUserId());
                    String name = u != null && u.getName() != null
                            ? u.getName()
                            : (g != null && g.getName() != null ? g.getName() : "User");
                    return new ExpenseParticipantDto(
                            p.getUserId(),
                            name,
                            p.getShareMinor(),
                            p.getRole(),
                            p.getSettlementStatus()
                    );
                })
                .toList();

        return new ExpenseItemDto(
                expense.getId(),
                expense.getName(),
                expense.getAmountMinor(),
                userShareMinor,
                expense.getCurrency(),
                expense.getPaymentMode(),
                expensesProperties.resolveBudgetSource(expense.getPaymentMode()),
                categoryId,
                categoryName,
                iconId,
                expense.getExpenseDate(),
                expense.isSplit(),
                expense.getCreatorUserId(),
                creatorName,
                isCreator,
                isCreator,
                expense.getVersion(),
                expense.getCreatedAt(),
                expense.getUpdatedAt(),
                participantDtos
        );
    }

    public YearMonth parseYearMonth(String monthParam) {
        if (monthParam == null || monthParam.isBlank()) {
            return YearMonth.now(clock);
        }
        try {
            return YearMonth.parse(monthParam.trim());
        } catch (DateTimeParseException ex) {
            throw new ExpenseApiException(ExpenseErrorCode.INVALID_MONTH_YEAR);
        }
    }

    private int resolveLimit(Integer limitParam) {
        if (limitParam == null) {
            return expensesProperties.getDefaultPageLimit();
        }
        if (limitParam < 1 || limitParam > expensesProperties.getMaxPageLimit()) {
            throw new ExpenseApiException(
                    ExpenseErrorCode.VALIDATION_ERROR,
                    "limit must be between 1 and " + expensesProperties.getMaxPageLimit());
        }
        return limitParam;
    }

    private String encodeCursor(Expense expense) {
        String raw = expense.getExpenseDate() + "|" + expense.getCreatedAt() + "|" + expense.getId();
        return Base64.getUrlEncoder().withoutPadding().encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private CursorParts decodeCursor(String cursor) {
        try {
            String decoded = new String(Base64.getUrlDecoder().decode(cursor), StandardCharsets.UTF_8);
            String[] parts = decoded.split("\\|");
            if (parts.length != 3) {
                throw new IllegalArgumentException("Invalid cursor format");
            }
            return new CursorParts(
                    LocalDate.parse(parts[0]),
                    Instant.parse(parts[1]),
                    UUID.fromString(parts[2])
            );
        } catch (Exception ex) {
            throw new ExpenseApiException(ExpenseErrorCode.INVALID_CURSOR);
        }
    }

    private record CursorParts(LocalDate expenseDate, Instant createdAt, UUID id) {
    }
}
