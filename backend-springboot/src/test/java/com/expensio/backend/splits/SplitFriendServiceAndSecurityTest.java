package com.expensio.backend.splits;

import com.expensio.backend.budgets.domain.Budget;
import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.repository.BudgetRepository;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.config.ExpensesProperties;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.domain.PaymentMode;
import com.expensio.backend.expenses.policy.ExpensesBudgetExpenseProvider;
import com.expensio.backend.expenses.repository.ExpenseParticipantRepository;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.friends.domain.Friendship;
import com.expensio.backend.friends.domain.FriendshipStatus;
import com.expensio.backend.friends.domain.Participant;
import com.expensio.backend.friends.domain.ParticipantKind;
import com.expensio.backend.friends.repository.FriendshipRepository;
import com.expensio.backend.friends.repository.GuestRepository;
import com.expensio.backend.friends.repository.ParticipantRepository;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.splits.config.SplitsProperties;
import com.expensio.backend.splits.controller.SplitBalanceAndPaymentController;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.exception.SplitApiException;
import com.expensio.backend.splits.exception.SplitErrorCode;
import com.expensio.backend.splits.repository.*;
import com.expensio.backend.splits.service.*;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SplitFriendServiceAndSecurityTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID USER_C = UUID.fromString("cccccccc-cccc-cccc-cccc-cccccccccccc");
    private static final UUID USER_D = UUID.fromString("dddddddd-dddd-dddd-dddd-dddddddddddd");
    private static final UUID GROUP_1 = UUID.fromString("11111111-1111-1111-1111-111111111111");
    private static final UUID GROUP_2 = UUID.fromString("22222222-2222-2222-2222-222222222222");

    private final List<SplitExpense> expenses = new ArrayList<>();
    private final List<SplitShare> shares = new ArrayList<>();
    private final List<SplitPayment> payments = new ArrayList<>();
    private final List<SplitIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<SplitAuditLog> auditLogs = new ArrayList<>();
    private final Map<String, Friendship> friendships = new HashMap<>();
    private final Map<UUID, SplitGroup> groups = new HashMap<>();
    private final Map<UUID, User> users = new HashMap<>();

    private MutableClock clock;
    private SplitsProperties properties;
    private SplitParticipantResolver resolver;
    private SplitFriendService friendService;
    private SplitPaymentService paymentService;
    private MockMvc mockMvc;
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);

    @BeforeEach
    void setUp() {
        expenses.clear();
        shares.clear();
        payments.clear();
        idempotencyKeys.clear();
        auditLogs.clear();
        friendships.clear();
        groups.clear();
        users.clear();

        clock = new MutableClock(Instant.parse("2026-12-07T10:00:00Z"));
        properties = new SplitsProperties();
        properties.setSettlementUndoWindowMinutes(60L);

        for (UUID id : List.of(USER_A, USER_B, USER_C, USER_D)) {
            User u = new User(null, id + "@test.local", nameFor(id));
            u.setId(id);
            users.put(id, u);
        }

        Friendship ab = new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED);
        ReflectionTestUtils.setField(ab, "id", UUID.randomUUID());
        friendships.put(pairKey(USER_A, USER_B), ab);

        Friendship bd = new Friendship(USER_B, USER_D, FriendshipStatus.ACCEPTED);
        ReflectionTestUtils.setField(bd, "id", UUID.randomUUID());
        friendships.put(pairKey(USER_B, USER_D), bd);

        Friendship cd = new Friendship(USER_C, USER_D, FriendshipStatus.ACCEPTED);
        ReflectionTestUtils.setField(cd, "id", UUID.randomUUID());
        friendships.put(pairKey(USER_C, USER_D), cd);

        SplitGroup g1 = new SplitGroup("Goa Trip", null, USER_A);
        ReflectionTestUtils.setField(g1, "id", GROUP_1);
        groups.put(GROUP_1, g1);

        SplitGroup g2 = new SplitGroup("Flatmates", null, USER_A);
        ReflectionTestUtils.setField(g2, "id", GROUP_2);
        groups.put(GROUP_2, g2);

        SplitExpenseRepository expenseRepo = mock(SplitExpenseRepository.class);
        when(expenseRepo.findActiveBetween(any(), any())).thenAnswer(inv -> {
            UUID a = inv.getArgument(0);
            UUID b = inv.getArgument(1);
            return expenses.stream()
                    .filter(e -> e.getStatus() == SplitExpenseStatus.ACTIVE)
                    .filter(e -> {
                        List<SplitShare> eShares = shares.stream()
                                .filter(s -> s.getSplitExpenseId().equals(e.getId())).toList();
                        boolean aPayerBShare = e.getPayerParticipantId().equals(a)
                                && eShares.stream().anyMatch(s -> s.getParticipantId().equals(b));
                        boolean bPayerAShare = e.getPayerParticipantId().equals(b)
                                && eShares.stream().anyMatch(s -> s.getParticipantId().equals(a));
                        return aPayerBShare || bPayerAShare;
                    })
                    .toList();
        });

        SplitShareRepository shareRepo = mock(SplitShareRepository.class);
        when(shareRepo.findBySplitExpenseIdIn(anyCollection())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            return shares.stream().filter(s -> ids.contains(s.getSplitExpenseId())).toList();
        });

        SplitPaymentRepository paymentRepo = mock(SplitPaymentRepository.class);
        when(paymentRepo.findBetween(any(), any())).thenAnswer(inv -> {
            UUID a = inv.getArgument(0);
            UUID b = inv.getArgument(1);
            return payments.stream()
                    .filter(p -> (p.getPayerParticipantId().equals(a) && p.getPayeeParticipantId().equals(b))
                            || (p.getPayerParticipantId().equals(b) && p.getPayeeParticipantId().equals(a)))
                    .sorted(Comparator.comparing(SplitPayment::getCreatedAt).reversed())
                    .toList();
        });
        when(paymentRepo.findById(any())).thenAnswer(inv -> {
            UUID id = inv.getArgument(0);
            return payments.stream().filter(p -> id.equals(p.getId())).findFirst();
        });
        when(paymentRepo.saveAndFlush(any())).thenAnswer(inv -> {
            SplitPayment p = inv.getArgument(0);
            if (p.getId() == null) {
                ReflectionTestUtils.setField(p, "id", UUID.randomUUID());
            }
            if (p.getCreatedAt() == null) {
                ReflectionTestUtils.setField(p, "createdAt", clock.instant());
            }
            ReflectionTestUtils.setField(p, "updatedAt", clock.instant());
            payments.removeIf(existing -> existing.getId().equals(p.getId()));
            payments.add(p);
            return p;
        });

        SplitGroupRepository groupRepo = mock(SplitGroupRepository.class);
        when(groupRepo.findAllById(anyCollection())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            return ids.stream().map(groups::get).filter(Objects::nonNull).toList();
        });

        SplitGroupMemberRepository groupMemberRepo = mock(SplitGroupMemberRepository.class);

        ParticipantRepository participantRepo = mock(ParticipantRepository.class);
        when(participantRepo.findAllById(anyCollection())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            List<Participant> result = new ArrayList<>();
            for (UUID id : ids) {
                result.add(new Participant(id, ParticipantKind.USER));
            }
            return result;
        });

        UserRepository userRepo = mock(UserRepository.class);
        when(userRepo.findById(any())).thenAnswer(inv -> Optional.ofNullable(users.get(inv.getArgument(0))));
        when(userRepo.findAllById(anyCollection())).thenAnswer(inv -> {
            Collection<UUID> ids = inv.getArgument(0);
            return ids.stream().map(users::get).filter(Objects::nonNull).toList();
        });

        GuestRepository guestRepo = mock(GuestRepository.class);
        when(guestRepo.findAllById(anyCollection())).thenReturn(List.of());
        when(guestRepo.findById(any())).thenReturn(Optional.empty());

        FriendshipRepository friendshipRepo = mock(FriendshipRepository.class);
        when(friendshipRepo.findBetween(any(), any())).thenAnswer(inv -> {
            UUID a = inv.getArgument(0);
            UUID b = inv.getArgument(1);
            return Optional.ofNullable(friendships.get(pairKey(a, b)));
        });

        SplitIdempotencyKeyRepository idemRepo = mock(SplitIdempotencyKeyRepository.class);
        when(idemRepo.findByUserIdAndOperationAndIdempotencyKey(any(), any(), any())).thenAnswer(inv -> {
            UUID u = inv.getArgument(0);
            String op = inv.getArgument(1);
            String k = inv.getArgument(2);
            return idempotencyKeys.stream()
                    .filter(item -> item.getUserId().equals(u) && item.getOperation().equals(op) && item.getIdempotencyKey().equals(k))
                    .findFirst();
        });
        when(idemRepo.save(any())).thenAnswer(inv -> {
            SplitIdempotencyKey k = inv.getArgument(0);
            idempotencyKeys.add(k);
            return k;
        });

        SplitAuditLogRepository auditRepo = mock(SplitAuditLogRepository.class);
        when(auditRepo.save(any())).thenAnswer(inv -> {
            SplitAuditLog log = inv.getArgument(0);
            auditLogs.add(log);
            return log;
        });

        SplitOutboxEventRepository outboxRepo = mock(SplitOutboxEventRepository.class);
        when(outboxRepo.save(any())).thenAnswer(inv -> inv.getArgument(0));

        resolver = new SplitParticipantResolver(
                participantRepo, userRepo, guestRepo, friendshipRepo, groupMemberRepo);
        SplitBalanceService balanceService = new SplitBalanceService(
                expenseRepo, shareRepo, paymentRepo, groupRepo, groupMemberRepo, resolver, clock);
        friendService = new SplitFriendService(
                expenseRepo, shareRepo, paymentRepo, groupRepo, resolver, properties, clock);
        paymentService = new SplitPaymentService(
                paymentRepo, idemRepo, auditRepo, outboxRepo, balanceService, resolver, properties, new FriendsRateLimiter(), clock);

        HandlerMethodArgumentResolver principalResolver = new HandlerMethodArgumentResolver() {
            @Override
            public boolean supportsParameter(MethodParameter parameter) {
                return parameter.hasParameterAnnotation(AuthenticationPrincipal.class)
                        && UserPrincipal.class.isAssignableFrom(parameter.getParameterType());
            }

            @Override
            public Object resolveArgument(MethodParameter parameter, ModelAndViewContainer mavContainer,
                                          NativeWebRequest webRequest, WebDataBinderFactory binderFactory) {
                return new UserPrincipal(activeCaller.get());
            }
        };

        mockMvc = MockMvcBuilders.standaloneSetup(new SplitBalanceAndPaymentController(balanceService, paymentService, friendService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Settle-up lifecycle: 500 -> settle 200 -> 300 -> settle 300 -> settled -> +1 rejected -> undo restores -> expired undo rejected")
    void settleUpLifecycle_MatchesRequiredSemantics() {
        addExpense(GROUP_1, USER_A, "Hotel", 100_000L, 50_000L, 50_000L, SplitExpenseStatus.ACTIVE, clock.instant());

        // Balance 50,000 paise (₹500) owed by B to A
        assertEquals(50_000L, friendService.getFriendDetail(USER_A, USER_B).netMinor());
        assertEquals(-50_000L, friendService.getFriendDetail(USER_B, USER_A).netMinor());

        // Settle 20,000 -> 30,000 owed immediately (CONFIRMED)
        SplitPaymentDto p1 = paymentService.settleWithFriend(
                USER_B, USER_A,
                new FriendSettleUpRequest(20_000L, SplitPaymentMethod.UPI, "Part 1", LocalDate.of(2026, 12, 7), null),
                "k-1");
        assertEquals(SplitPaymentStatus.CONFIRMED, p1.status());
        assertEquals(30_000L, friendService.getFriendDetail(USER_A, USER_B).netMinor());

        // Settle remaining 30,000 -> settled (0)
        SplitPaymentDto p2 = paymentService.settleWithFriend(
                USER_B, USER_A,
                new FriendSettleUpRequest(30_000L, SplitPaymentMethod.CASH, "Part 2", LocalDate.of(2026, 12, 7), null),
                "k-2");
        assertEquals(SplitPaymentStatus.CONFIRMED, p2.status());
        FriendDetailResponse settled = friendService.getFriendDetail(USER_A, USER_B);
        assertEquals(0L, settled.netMinor());
        assertEquals(FriendBalanceDirection.SETTLED, settled.direction());

        // Settle 1 paise more -> rejected
        SplitApiException overEx = assertThrows(SplitApiException.class, () ->
                paymentService.settleWithFriend(
                        USER_B, USER_A,
                        new FriendSettleUpRequest(1L, SplitPaymentMethod.OTHER, null, null, null),
                        "k-3"));
        assertEquals(SplitErrorCode.PAYMENT_EXCEEDS_DEBT, overEx.getErrorCode());

        // Undo last payment within window -> 30,000 restored + audit log
        SplitPaymentDto undone = paymentService.undoSettlement(USER_B, p2.id());
        assertEquals(SplitPaymentStatus.REVERSED, undone.status());
        assertEquals(30_000L, friendService.getFriendDetail(USER_A, USER_B).netMinor());
        assertTrue(auditLogs.stream().anyMatch(log -> "SETTLEMENT_UNDONE".equals(log.getAction())));

        // Undo p1 after window -> rejected
        clock.advanceMinutes(61);
        SplitApiException expiredEx = assertThrows(SplitApiException.class, () ->
                paymentService.undoSettlement(USER_B, p1.id()));
        assertEquals(SplitErrorCode.INVALID_PAYMENT_STATE, expiredEx.getErrorCode());
    }

    @Test
    @DisplayName("Sum check invariant: directNetMinor + sum(groupBreakdowns) == netMinor across two shared groups before and after payment")
    void sumCheckAcrossTwoGroupsAndDirect_HoldsBeforeAndAfterSettlement() {
        // Direct: B owes A 10,000; Group 1: B owes A 20,000; Group 2: B owes A 20,000 => Net = 50,000
        addExpense(null, USER_A, "Cab", 20_000L, 10_000L, 10_000L, SplitExpenseStatus.ACTIVE, clock.instant());
        addExpense(GROUP_1, USER_A, "Boat", 40_000L, 20_000L, 20_000L, SplitExpenseStatus.ACTIVE, clock.instant());
        addExpense(GROUP_2, USER_A, "WiFi", 40_000L, 20_000L, 20_000L, SplitExpenseStatus.ACTIVE, clock.instant());

        FriendDetailResponse before = friendService.getFriendDetail(USER_A, USER_B);
        assertSumInvariant(before);
        assertEquals(50_000L, before.netMinor());
        assertEquals(10_000L, before.directNetMinor());
        assertEquals(2, before.groupBreakdowns().size());

        // Settle 25,000 ungrouped: direct (10,000) -> 0, Group 1 (20,000) -> 5,000, Group 2 stays 20,000
        paymentService.settleWithFriend(
                USER_B, USER_A,
                new FriendSettleUpRequest(25_000L, SplitPaymentMethod.UPI, null, null, null),
                "sum-1");
        FriendDetailResponse mid = friendService.getFriendDetail(USER_A, USER_B);
        assertSumInvariant(mid);
        assertEquals(25_000L, mid.netMinor());
        assertEquals(0L, mid.directNetMinor());

        // Settle remaining 25,000 -> all buckets settle to 0
        paymentService.settleWithFriend(
                USER_B, USER_A,
                new FriendSettleUpRequest(25_000L, SplitPaymentMethod.BANK_TRANSFER, null, null, null),
                "sum-2");
        FriendDetailResponse after = friendService.getFriendDetail(USER_A, USER_B);
        assertSumInvariant(after);
        assertEquals(0L, after.netMinor());
        assertEquals(0L, after.directNetMinor());
        assertTrue(after.groupBreakdowns().stream().allMatch(g -> g.netMinor() == 0L));
    }

    @Test
    @DisplayName("Removed and blocked friends keep existing balance readable but block new settle-up and new shared expenses")
    void removedAndBlockedFriends_ReadAllowedAndMutationsBlocked() throws Exception {
        addExpense(null, USER_A, "Lunch", 10_000L, 5_000L, 5_000L, SplitExpenseStatus.ACTIVE, clock.instant());

        // 1. Removed friendship: balance remains readable, settle-up and new expense blocked
        friendships.remove(pairKey(USER_A, USER_B));
        activeCaller.set(USER_A);
        mockMvc.perform(get("/api/v1/splits/friends/{friendId}", USER_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netMinor").value(5_000))
                .andExpect(jsonPath("$.relationshipStatus").value("REMOVED"))
                .andExpect(jsonPath("$.canSettle").value(false));

        mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_B)
                        .header("Idempotency-Key", "removed-settle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":5000,\"method\":\"UPI\"}"))
                .andExpect(status().isUnprocessableEntity());

        SplitApiException removedExpenseEx = assertThrows(SplitApiException.class,
                () -> resolver.assertEligibleForUserOrGroup(USER_A, USER_B, null));
        assertEquals(SplitErrorCode.INVALID_SPLIT_PARTICIPANT, removedExpenseEx.getErrorCode());

        // 2. Blocked / suspended user with accepted friendship row: readable with BLOCKED, mutations blocked
        Friendship restored = new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED);
        ReflectionTestUtils.setField(restored, "id", UUID.randomUUID());
        friendships.put(pairKey(USER_A, USER_B), restored);
        users.get(USER_B).setStatus("DISABLED");

        mockMvc.perform(get("/api/v1/splits/friends/{friendId}", USER_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netMinor").value(5_000))
                .andExpect(jsonPath("$.relationshipStatus").value("BLOCKED"))
                .andExpect(jsonPath("$.canSettle").value(false));

        mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_B)
                        .header("Idempotency-Key", "blocked-settle")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":5000,\"method\":\"UPI\"}"))
                .andExpect(status().isUnprocessableEntity());

        SplitApiException blockedExpenseEx = assertThrows(SplitApiException.class,
                () -> resolver.assertEligibleForUserOrGroup(USER_A, USER_B, null));
        assertEquals(SplitErrorCode.INVALID_SPLIT_PARTICIPANT, blockedExpenseEx.getErrorCode());
    }

    @Test
    @DisplayName("MockMvc authz & idempotency: two users isolated, guessed id 404, duplicate key replays, mismatched payload 409, per-user keys")
    void mockMvcAuthorizationAndIdempotency() throws Exception {
        addExpense(null, USER_A, "Coffee", 1_000L, 500L, 500L, SplitExpenseStatus.ACTIVE, clock.instant());
        // Add C->D expense of 800 (D owes C 400)
        addPairExpense(UUID.randomUUID(), null, USER_C, USER_D, "Tea", 800L, 400L, 400L, SplitExpenseStatus.ACTIVE, clock.instant());

        // User A cannot read or settle User B's friendship with D, nor random guessed UUID, nor non-friend C
        activeCaller.set(USER_A);
        mockMvc.perform(get("/api/v1/splits/friends/{friendId}", USER_D))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/splits/friends/{friendId}/history", USER_D))
                .andExpect(status().isNotFound());
        mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_D)
                        .header("Idempotency-Key", "a-try-d")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":400,\"method\":\"UPI\"}"))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/splits/friends/{friendId}", UUID.randomUUID()))
                .andExpect(status().isNotFound());
        mockMvc.perform(get("/api/v1/splits/friends/{friendId}", USER_C))
                .andExpect(status().isNotFound());

        // Duplicate idempotency key creates exactly one payment and returns identical response
        activeCaller.set(USER_B);
        MvcResult first = mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_A)
                        .header("Idempotency-Key", "shared-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":500,\"method\":\"UPI\",\"note\":\"Done\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amountMinor").value(500))
                .andReturn();

        MvcResult second = mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_A)
                        .header("Idempotency-Key", "shared-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":500,\"method\":\"UPI\",\"note\":\"Done\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amountMinor").value(500))
                .andReturn();
        assertEquals(first.getResponse().getContentAsString(), second.getResponse().getContentAsString());

        // Same key with different amount -> 409 conflict
        mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_A)
                        .header("Idempotency-Key", "shared-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":400,\"method\":\"UPI\",\"note\":\"Done\"}"))
                .andExpect(status().isConflict());

        // Same key used by a DIFFERENT user (USER_D settling with USER_C) -> allowed!
        activeCaller.set(USER_D);
        mockMvc.perform(post("/api/v1/splits/friends/{friendId}/settle", USER_C)
                        .header("Idempotency-Key", "shared-key")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"amountMinor\":400,\"method\":\"CASH\"}"))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.amountMinor").value(400));

        assertEquals(2, payments.size());
    }

    @Test
    @DisplayName("Settlements never count as expenses and never alter budget spent amount")
    void settlementDoesNotChangeBudgetSpent() {
        UUID budgetId = UUID.randomUUID();
        Budget budget = new Budget(USER_B, "Food", "food", "food", 50_000L, "INR", BudgetSource.INCOME, 12, 2026, false, null);
        ReflectionTestUtils.setField(budget, "id", budgetId);

        Expense personalExpense = new Expense(USER_B, "Groceries", 15_000L, "INR",
                PaymentMode.DEBIT_CARD, "food", LocalDate.of(2026, 12, 7), false);
        ReflectionTestUtils.setField(personalExpense, "id", UUID.randomUUID());

        BudgetRepository budgetRepo = mock(BudgetRepository.class);
        when(budgetRepo.findByUserIdAndYearAndMonthOrderByCreatedAtAscIdAsc(USER_B, 2026, 12))
                .thenReturn(List.of(budget));
        ExpenseRepository personalExpenseRepo = mock(ExpenseRepository.class);
        when(personalExpenseRepo.findAllVisibleForMonth(eq(USER_B), any(), any()))
                .thenReturn(List.of(personalExpense));
        ExpenseParticipantRepository participantRepo = mock(ExpenseParticipantRepository.class);
        ExpensesBudgetExpenseProvider spendProvider = new ExpensesBudgetExpenseProvider(
                personalExpenseRepo, participantRepo, budgetRepo, new ExpensesProperties());

        assertEquals(15_000L, spendProvider.getSpentMinorByBudget(USER_B, 2026, 12).get(budgetId));

        addExpense(null, USER_A, "Dinner", 40_000L, 20_000L, 20_000L, SplitExpenseStatus.ACTIVE, clock.instant());
        paymentService.settleWithFriend(
                USER_B, USER_A,
                new FriendSettleUpRequest(20_000L, SplitPaymentMethod.UPI, "Settle", LocalDate.of(2026, 12, 7), null),
                "budget-check");

        assertEquals(15_000L, spendProvider.getSpentMinorByBudget(USER_B, 2026, 12).get(budgetId));
    }

    @Test
    @DisplayName("History excludes voided expenses, shows each side's share, and paginates deterministically on identical timestamps")
    void historyExcludesVoidedShowsSharesAndPaginatesIdenticalTimestamps() {
        Instant sameTs = clock.instant();
        UUID id1 = UUID.fromString("00000000-0000-0000-0000-000000000001");
        UUID id2 = UUID.fromString("00000000-0000-0000-0000-000000000002");
        UUID id3 = UUID.fromString("00000000-0000-0000-0000-000000000003");
        UUID voidedId = UUID.fromString("00000000-0000-0000-0000-000000000004");

        addExpenseWithId(id1, null, USER_A, "Item 1", 3_000L, 1_000L, 2_000L, SplitExpenseStatus.ACTIVE, sameTs);
        addExpenseWithId(id2, null, USER_A, "Item 2", 2_000L, 1_000L, 1_000L, SplitExpenseStatus.ACTIVE, sameTs);
        addExpenseWithId(id3, null, USER_A, "Item 3", 2_000L, 1_000L, 1_000L, SplitExpenseStatus.ACTIVE, sameTs);
        addExpenseWithId(voidedId, null, USER_A, "Voided", 9_000L, 4_500L, 4_500L, SplitExpenseStatus.VOIDED, sameTs);

        FriendHistoryPageDto page1 = friendService.getFriendHistory(USER_A, USER_B, null, 2);
        assertEquals(2, page1.items().size());
        assertTrue(page1.hasMore());
        assertNotNull(page1.nextCursor());

        FriendHistoryPageDto page2 = friendService.getFriendHistory(USER_A, USER_B, page1.nextCursor(), 2);
        assertEquals(1, page2.items().size());
        assertFalse(page2.hasMore());

        List<FriendHistoryItemDto> all = new ArrayList<>();
        all.addAll(page1.items());
        all.addAll(page2.items());

        Set<UUID> seen = new HashSet<>();
        all.forEach(i -> seen.add(i.id()));
        assertEquals(Set.of(id1, id2, id3), seen);
        assertFalse(seen.contains(voidedId));

        FriendHistoryItemDto item1 = all.stream().filter(i -> i.id().equals(id1)).findFirst().orElseThrow();
        assertEquals(1_000L, item1.yourShareMinor());
        assertEquals(2_000L, item1.friendShareMinor());
    }

    private static void assertSumInvariant(FriendDetailResponse detail) {
        long groupsSum = detail.groupBreakdowns().stream().mapToLong(FriendGroupBalanceDto::netMinor).sum();
        assertEquals(detail.netMinor(), detail.directNetMinor() + groupsSum);
    }

    private void addExpense(UUID groupId, UUID payer, String title, long total, long aShare, long bShare,
                            SplitExpenseStatus status, Instant createdAt) {
        addExpenseWithId(UUID.randomUUID(), groupId, payer, title, total, aShare, bShare, status, createdAt);
    }

    private void addExpenseWithId(UUID id, UUID groupId, UUID payer, String title, long total, long aShare, long bShare,
                                  SplitExpenseStatus status, Instant createdAt) {
        addPairExpense(id, groupId, payer, payer.equals(USER_A) ? USER_B : USER_A, title, total,
                payer.equals(USER_A) ? aShare : bShare, payer.equals(USER_A) ? bShare : aShare, status, createdAt);
    }

    private void addPairExpense(UUID id, UUID groupId, UUID payer, UUID other, String title, long total,
                                long payerShare, long otherShare, SplitExpenseStatus status, Instant createdAt) {
        SplitExpense e = new SplitExpense(groupId, payer, payer, title, total, "INR",
                SplitMethod.EXACT_AMOUNT, LocalDate.of(2026, 12, 7), "Food", null, null);
        ReflectionTestUtils.setField(e, "id", id);
        ReflectionTestUtils.setField(e, "status", status);
        ReflectionTestUtils.setField(e, "createdAt", createdAt);
        ReflectionTestUtils.setField(e, "updatedAt", createdAt);
        expenses.add(e);

        SplitShare sp = new SplitShare(id, payer, payerShare, null, null);
        ReflectionTestUtils.setField(sp, "id", UUID.randomUUID());
        SplitShare so = new SplitShare(id, other, otherShare, null, null);
        ReflectionTestUtils.setField(so, "id", UUID.randomUUID());
        shares.add(sp);
        shares.add(so);
    }

    private static String pairKey(UUID a, UUID b) {
        return a.compareTo(b) < 0 ? a + ":" + b : b + ":" + a;
    }

    private static String nameFor(UUID id) {
        if (USER_A.equals(id)) return "Alice";
        if (USER_B.equals(id)) return "Bob";
        if (USER_C.equals(id)) return "Charlie";
        if (USER_D.equals(id)) return "Diana";
        return "User";
    }

    private static final class MutableClock extends Clock {
        private Instant instant;

        private MutableClock(Instant instant) {
            this.instant = instant;
        }

        void advanceMinutes(long minutes) {
            instant = instant.plusSeconds(minutes * 60);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return instant;
        }
    }
}
