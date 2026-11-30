package com.expensio.backend.splits;

import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.friends.domain.*;
import com.expensio.backend.friends.repository.FriendshipRepository;
import com.expensio.backend.friends.repository.GuestRepository;
import com.expensio.backend.friends.repository.ParticipantRepository;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.splits.config.SplitsProperties;
import com.expensio.backend.splits.controller.SplitBalanceAndPaymentController;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.repository.*;
import com.expensio.backend.splits.service.SplitBalanceService;
import com.expensio.backend.splits.service.SplitParticipantResolver;
import com.expensio.backend.splits.service.SplitPaymentService;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
import org.springframework.data.domain.Pageable;
import org.springframework.http.MediaType;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.bind.support.WebDataBinderFactory;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.method.support.HandlerMethodArgumentResolver;
import org.springframework.web.method.support.ModelAndViewContainer;

import java.lang.reflect.Proxy;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SplitsBalanceAndPaymentTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Participant> participants = new ConcurrentHashMap<>();
    private final List<Friendship> friendships = new ArrayList<>();
    private final List<SplitExpense> expenses = new ArrayList<>();
    private final List<SplitShare> shares = new ArrayList<>();
    private final Map<UUID, SplitPayment> payments = new ConcurrentHashMap<>();
    private final List<SplitAuditLog> auditLogs = new ArrayList<>();
    private final List<SplitOutboxEvent> outboxEvents = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_B);
    private final ObjectMapper objectMapper = new ObjectMapper();

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        participants.clear();
        friendships.clear();
        expenses.clear();
        shares.clear();
        payments.clear();
        auditLogs.clear();
        outboxEvents.clear();
        activeCaller.set(USER_B);

        seedUser(USER_A, "Alice");
        seedUser(USER_B, "Bob");
        friendships.add(new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED));

        // Alice paid 20,000 split equally -> Bob owes Alice 10,000
        SplitExpense e = new SplitExpense(null, USER_A, USER_A, "Dinner", 20_000L, "INR",
                SplitMethod.EQUAL, LocalDate.of(2026, 11, 20), null, null, null);
        e.setId(UUID.randomUUID());
        expenses.add(e);
        shares.add(new SplitShare(e.getId(), USER_A, 10_000L, null, null));
        shares.add(new SplitShare(e.getId(), USER_B, 10_000L, null, null));

        Clock fixedClock = Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC);
        SplitParticipantResolver resolver = new SplitParticipantResolver(
                participantRepoProxy(),
                userRepoProxy(),
                guestRepoProxy(),
                friendshipRepoProxy(),
                memberRepoProxy()
        );

        SplitBalanceService balanceService = new SplitBalanceService(
                expenseRepoProxy(),
                shareRepoProxy(),
                paymentRepoProxy(),
                groupRepoProxy(),
                memberRepoProxy(),
                resolver,
                fixedClock
        );

        SplitPaymentService paymentService = new SplitPaymentService(
                paymentRepoProxy(),
                idempotencyRepoProxy(),
                auditRepoProxy(),
                outboxRepoProxy(),
                balanceService,
                resolver,
                new SplitsProperties(),
                new FriendsRateLimiter(),
                fixedClock
        );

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

        mockMvc = MockMvcBuilders.standaloneSetup(new SplitBalanceAndPaymentController(balanceService, paymentService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Pending payment reserves debt without reducing confirmed balance; confirm reduces debt; reverse restores it")
    void paymentLifecycleAndBalances_WorkAsSpecified() throws Exception {
        // Bob owes Alice 10,000
        activeCaller.set(USER_B);
        mockMvc.perform(get("/api/v1/splits/balances"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.youOweMinor").value(10_000))
                .andExpect(jsonPath("$.owedToYouMinor").value(0));

        // Bob requests payment of 6,000 -> PENDING
        MvcResult payRes = mockMvc.perform(post("/api/v1/splits/payments")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "counterpartyParticipantId": "%s",
                                  "amountMinor": 6000,
                                  "method": "UPI",
                                  "recordedByCreditor": false
                                }
                                """.formatted(USER_A)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("PENDING"))
                .andReturn();

        UUID paymentId = UUID.fromString(objectMapper.readTree(payRes.getResponse().getContentAsString()).get("id").asText());

        // Confirmed balance for Bob is STILL 10,000, pendingOutgoingMinor is 6,000
        mockMvc.perform(get("/api/v1/splits/balances"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.youOweMinor").value(10_000))
                .andExpect(jsonPath("$.pendingOutgoingMinor").value(6_000));

        // Second request for 5,000 exceeds remaining eligible 4,000 -> 422 PAYMENT_EXCEEDS_DEBT
        mockMvc.perform(post("/api/v1/splits/payments")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "counterpartyParticipantId": "%s",
                                  "amountMinor": 5000,
                                  "method": "CASH",
                                  "recordedByCreditor": false
                                }
                                """.formatted(USER_A)))
                .andExpect(status().isUnprocessableEntity())
                .andExpect(jsonPath("$.code").value("PAYMENT_EXCEEDS_DEBT"));

        // Alice (creditor) confirms -> Bob's debt drops to 4,000
        activeCaller.set(USER_A);
        mockMvc.perform(post("/api/v1/splits/payments/" + paymentId + "/confirm"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("CONFIRMED"));

        mockMvc.perform(get("/api/v1/splits/balances/people/" + USER_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netMinor").value(4_000));

        // Alice forgives 1,500 -> Bob's debt drops to 2,500
        mockMvc.perform(post("/api/v1/splits/forgive")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "debtorParticipantId": "%s",
                                  "amountMinor": 1500,
                                  "note": "Keep the change"
                                }
                                """.formatted(USER_B)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.status").value("FORGIVEN"));

        mockMvc.perform(get("/api/v1/splits/balances/people/" + USER_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netMinor").value(2_500));

        // Reverse the 6,000 payment -> debt goes back to 8,500
        mockMvc.perform(post("/api/v1/splits/payments/" + paymentId + "/reverse"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("REVERSED"));

        mockMvc.perform(get("/api/v1/splits/balances/people/" + USER_B))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.netMinor").value(8_500));

        mockMvc.perform(get("/api/v1/splits/activity"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(4));
    }

    private void seedUser(UUID id, String name) {
        User u = new User(null, name.toLowerCase() + "@example.com", name);
        u.setId(id);
        users.put(id, u);
        participants.put(id, new Participant(id, ParticipantKind.USER));
    }

    private SplitExpenseRepository expenseRepoProxy() {
        return (SplitExpenseRepository) Proxy.newProxyInstance(
                SplitExpenseRepository.class.getClassLoader(),
                new Class<?>[]{SplitExpenseRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findInvolvingParticipant" -> {
                        UUID pid = (UUID) args[0];
                        SplitExpenseStatus st = (SplitExpenseStatus) args[1];
                        yield expenses.stream()
                                .filter(e -> e.getStatus() == st)
                                .filter(e -> e.getPayerParticipantId().equals(pid)
                                        || e.getCreatorUserId().equals(pid)
                                        || shares.stream().anyMatch(s -> s.getSplitExpenseId().equals(e.getId()) && s.getParticipantId().equals(pid)))
                                .toList();
                    }
                    case "findActiveBetween" -> {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        yield expenses.stream()
                                .filter(e -> e.getStatus() == SplitExpenseStatus.ACTIVE)
                                .filter(e -> (e.getPayerParticipantId().equals(a) && shares.stream().anyMatch(s -> s.getSplitExpenseId().equals(e.getId()) && s.getParticipantId().equals(b)))
                                        || (e.getPayerParticipantId().equals(b) && shares.stream().anyMatch(s -> s.getSplitExpenseId().equals(e.getId()) && s.getParticipantId().equals(a))))
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitExpenseRepository method: " + method.getName());
                });
    }

    private SplitShareRepository shareRepoProxy() {
        return (SplitShareRepository) Proxy.newProxyInstance(
                SplitShareRepository.class.getClassLoader(),
                new Class<?>[]{SplitShareRepository.class},
                (proxy, method, args) -> {
                    if ("findBySplitExpenseIdIn".equals(method.getName())) {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        return shares.stream().filter(s -> ids.contains(s.getSplitExpenseId())).toList();
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitShareRepository method: " + method.getName());
                });
    }

    private SplitPaymentRepository paymentRepoProxy() {
        return (SplitPaymentRepository) Proxy.newProxyInstance(
                SplitPaymentRepository.class.getClassLoader(),
                new Class<?>[]{SplitPaymentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        SplitPayment p = (SplitPayment) args[0];
                        if (p.getId() == null) p.setId(UUID.randomUUID());
                        p.onCreate();
                        payments.put(p.getId(), p);
                        yield p;
                    }
                    case "findById" -> Optional.ofNullable(payments.get(args[0]));
                    case "findInvolvingParticipant" -> {
                        UUID pid = (UUID) args[0];
                        yield payments.values().stream()
                                .filter(p -> p.getPayerParticipantId().equals(pid) || p.getPayeeParticipantId().equals(pid))
                                .toList();
                    }
                    case "findBetween" -> {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        yield payments.values().stream()
                                .filter(p -> (p.getPayerParticipantId().equals(a) && p.getPayeeParticipantId().equals(b))
                                        || (p.getPayerParticipantId().equals(b) && p.getPayeeParticipantId().equals(a)))
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitPaymentRepository method: " + method.getName());
                });
    }

    private SplitGroupRepository groupRepoProxy() {
        return (SplitGroupRepository) Proxy.newProxyInstance(
                SplitGroupRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupRepository.class},
                (proxy, method, args) -> List.of());
    }

    private SplitGroupMemberRepository memberRepoProxy() {
        return (SplitGroupMemberRepository) Proxy.newProxyInstance(
                SplitGroupMemberRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupMemberRepository.class},
                (proxy, method, args) -> false);
    }

    private SplitIdempotencyKeyRepository idempotencyRepoProxy() {
        return (SplitIdempotencyKeyRepository) Proxy.newProxyInstance(
                SplitIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{SplitIdempotencyKeyRepository.class},
                (proxy, method, args) -> Optional.empty());
    }

    private SplitAuditLogRepository auditRepoProxy() {
        return (SplitAuditLogRepository) Proxy.newProxyInstance(
                SplitAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{SplitAuditLogRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        SplitAuditLog log = (SplitAuditLog) args[0];
                        auditLogs.add(log);
                        yield log;
                    }
                    case "findByActorUserIdOrderByCreatedAtDesc" -> {
                        UUID actor = (UUID) args[0];
                        Pageable pageable = (Pageable) args[1];
                        yield auditLogs.stream()
                                .filter(a -> a.getActorUserId().equals(actor))
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    case "findByActorUserIdOrAggregateIdInOrderByCreatedAtDesc" -> {
                        UUID actor = (UUID) args[0];
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[1];
                        Pageable pageable = (Pageable) args[2];
                        yield auditLogs.stream()
                                .filter(a -> a.getActorUserId().equals(actor) || ids.contains(a.getAggregateId()))
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitAuditLogRepository method: " + method.getName());
                });
    }

    private SplitOutboxEventRepository outboxRepoProxy() {
        return (SplitOutboxEventRepository) Proxy.newProxyInstance(
                SplitOutboxEventRepository.class.getClassLoader(),
                new Class<?>[]{SplitOutboxEventRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        SplitOutboxEvent evt = (SplitOutboxEvent) args[0];
                        outboxEvents.add(evt);
                        return evt;
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitOutboxEventRepository method: " + method.getName());
                });
    }

    private ParticipantRepository participantRepoProxy() {
        return (ParticipantRepository) Proxy.newProxyInstance(
                ParticipantRepository.class.getClassLoader(),
                new Class<?>[]{ParticipantRepository.class},
                (proxy, method, args) -> {
                    if ("findAllById".equals(method.getName())) {
                        @SuppressWarnings("unchecked")
                        Iterable<UUID> ids = (Iterable<UUID>) args[0];
                        List<Participant> list = new ArrayList<>();
                        for (UUID id : ids) {
                            if (participants.containsKey(id)) list.add(participants.get(id));
                        }
                        return list;
                    }
                    if ("findById".equals(method.getName())) {
                        return Optional.ofNullable(participants.get(args[0]));
                    }
                    throw new UnsupportedOperationException("Unimplemented ParticipantRepository method: " + method.getName());
                });
    }

    private UserRepository userRepoProxy() {
        return (UserRepository) Proxy.newProxyInstance(
                UserRepository.class.getClassLoader(),
                new Class<?>[]{UserRepository.class},
                (proxy, method, args) -> {
                    if ("findAllById".equals(method.getName())) {
                        @SuppressWarnings("unchecked")
                        Iterable<UUID> ids = (Iterable<UUID>) args[0];
                        List<User> list = new ArrayList<>();
                        for (UUID id : ids) {
                            if (users.containsKey(id)) list.add(users.get(id));
                        }
                        return list;
                    }
                    throw new UnsupportedOperationException("Unimplemented UserRepository method: " + method.getName());
                });
    }

    private GuestRepository guestRepoProxy() {
        return (GuestRepository) Proxy.newProxyInstance(
                GuestRepository.class.getClassLoader(),
                new Class<?>[]{GuestRepository.class},
                (proxy, method, args) -> List.of());
    }

    private FriendshipRepository friendshipRepoProxy() {
        return (FriendshipRepository) Proxy.newProxyInstance(
                FriendshipRepository.class.getClassLoader(),
                new Class<?>[]{FriendshipRepository.class},
                (proxy, method, args) -> {
                    if ("findBetween".equals(method.getName())) {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        return friendships.stream()
                                .filter(f -> (f.getRequesterId().equals(a) && f.getAddresseeId().equals(b))
                                        || (f.getRequesterId().equals(b) && f.getAddresseeId().equals(a)))
                                .findFirst();
                    }
                    throw new UnsupportedOperationException("Unimplemented FriendshipRepository method: " + method.getName());
                });
    }
}
