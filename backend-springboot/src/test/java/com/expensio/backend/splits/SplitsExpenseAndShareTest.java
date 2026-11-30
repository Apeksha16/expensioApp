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
import com.expensio.backend.splits.controller.SplitExpenseController;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.repository.*;
import com.expensio.backend.splits.service.SplitExpenseService;
import com.expensio.backend.splits.service.SplitParticipantResolver;
import com.expensio.backend.user.User;
import com.expensio.backend.user.UserRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.MethodParameter;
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
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SplitsExpenseAndShareTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Participant> participants = new ConcurrentHashMap<>();
    private final List<Friendship> friendships = new ArrayList<>();
    private final Map<UUID, SplitExpense> expenses = new ConcurrentHashMap<>();
    private final List<SplitShare> shares = new ArrayList<>();
    private final List<SplitPayment> payments = new ArrayList<>();
    private final List<SplitIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<SplitAuditLog> auditLogs = new ArrayList<>();
    private final List<SplitOutboxEvent> outboxEvents = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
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
        idempotencyKeys.clear();
        auditLogs.clear();
        outboxEvents.clear();
        activeCaller.set(USER_A);

        seedUser(USER_A, "Alice");
        seedUser(USER_B, "Bob");
        friendships.add(new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED));

        SplitParticipantResolver resolver = new SplitParticipantResolver(
                participantRepoProxy(),
                userRepoProxy(),
                guestRepoProxy(),
                friendshipRepoProxy(),
                memberRepoProxy()
        );

        SplitExpenseService service = new SplitExpenseService(
                expenseRepoProxy(),
                shareRepoProxy(),
                groupRepoProxy(),
                memberRepoProxy(),
                paymentRepoProxy(),
                idempotencyRepoProxy(),
                auditRepoProxy(),
                outboxRepoProxy(),
                resolver,
                new SplitsProperties(),
                new FriendsRateLimiter(),
                Clock.fixed(Instant.parse("2026-11-20T10:00:00Z"), ZoneOffset.UTC)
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

        mockMvc = MockMvcBuilders.standaloneSetup(new SplitExpenseController(service))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Supports PERCENTAGE and SHARES split methods with deterministic remainder and idempotency")
    void percentageAndShares_AndIdempotency() throws Exception {
        // SHARES: 10000 split 2:1 -> 6667 and 3333
        String body = """
                {
                  "title": "Cab",
                  "totalMinor": 10000,
                  "splitMethod": "SHARES",
                  "expenseDate": "2026-11-20",
                  "shares": [
                    { "participantId": "%s", "weight": 2 },
                    { "participantId": "%s", "weight": 1 }
                  ]
                }
                """.formatted(USER_A, USER_B);

        MvcResult res = mockMvc.perform(post("/api/v1/splits/expenses")
                        .header("Idempotency-Key", "split-idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.shares[0].shareMinor").value(6667))
                .andExpect(jsonPath("$.shares[1].shareMinor").value(3333))
                .andReturn();

        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        String firstId = json.get("id").asText();

        // Replay returns same ID
        mockMvc.perform(post("/api/v1/splits/expenses")
                        .header("Idempotency-Key", "split-idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.id").value(firstId));

        assertThat(expenses).hasSize(1);

        // PERCENTAGE: 10001 split 50%/50% (5000/5000 bps) -> 5001 and 5000
        mockMvc.perform(post("/api/v1/splits/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Snacks",
                                  "totalMinor": 10001,
                                  "splitMethod": "PERCENTAGE",
                                  "expenseDate": "2026-11-20",
                                  "shares": [
                                    { "participantId": "%s", "percentageBps": 5000 },
                                    { "participantId": "%s", "percentageBps": 5000 }
                                  ]
                                }
                                """.formatted(USER_A, USER_B)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.shares[0].shareMinor").value(5001))
                .andExpect(jsonPath("$.shares[1].shareMinor").value(5000));
    }

    @Test
    @DisplayName("Participant can flag/acknowledge share, confirmed payment blocks edit, and voiding marks VOIDED")
    void shareReviewPaymentLockAndVoid_WorkCorrectly() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/v1/splits/expenses")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Dinner",
                                  "totalMinor": 20000,
                                  "splitMethod": "EQUAL",
                                  "expenseDate": "2026-11-20",
                                  "shares": [
                                    { "participantId": "%s" },
                                    { "participantId": "%s" }
                                  ]
                                }
                                """.formatted(USER_A, USER_B)))
                .andExpect(status().isCreated())
                .andReturn();

        UUID expenseId = UUID.fromString(objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText());

        // Bob flags his share
        activeCaller.set(USER_B);
        mockMvc.perform(post("/api/v1/splits/expenses/" + expenseId + "/shares/review")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "status": "FLAGGED",
                                  "flagReason": "Wrong amount"
                                }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.shares[1].reviewStatus").value("FLAGGED"))
                .andExpect(jsonPath("$.shares[1].flagReason").value("Wrong amount"));

        // Confirmed payment blocks direct edit
        payments.add(new SplitPayment(null, USER_B, USER_A, 5_000L, "INR",
                SplitPaymentMethod.UPI, SplitPaymentStatus.CONFIRMED, false, false, null, null, null, null));

        activeCaller.set(USER_A);
        mockMvc.perform(put("/api/v1/splits/expenses/" + expenseId)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Dinner Edited",
                                  "totalMinor": 22000,
                                  "splitMethod": "EQUAL",
                                  "expenseDate": "2026-11-20",
                                  "version": 0,
                                  "shares": [
                                    { "participantId": "%s" },
                                    { "participantId": "%s" }
                                  ]
                                }
                                """.formatted(USER_A, USER_B)))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("SPLIT_EXPENSE_LOCKED_BY_PAYMENTS"));

        // Voiding works
        mockMvc.perform(post("/api/v1/splits/expenses/" + expenseId + "/void")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "reason": "Replacing with corrected split" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.status").value("VOIDED"));
        assertThat(outboxEvents).anyMatch(e -> "SPLIT_EXPENSE_VOIDED".equals(e.getEventType()));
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
                    case "save", "saveAndFlush" -> {
                        SplitExpense e = (SplitExpense) args[0];
                        if (e.getId() == null) e.setId(UUID.randomUUID());
                        e.onCreate();
                        expenses.put(e.getId(), e);
                        yield e;
                    }
                    case "findById" -> Optional.ofNullable(expenses.get(args[0]));
                    default -> throw new UnsupportedOperationException("Unimplemented SplitExpenseRepository method: " + method.getName());
                });
    }

    private SplitShareRepository shareRepoProxy() {
        return (SplitShareRepository) Proxy.newProxyInstance(
                SplitShareRepository.class.getClassLoader(),
                new Class<?>[]{SplitShareRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        SplitShare s = (SplitShare) args[0];
                        if (s.getId() == null) {
                            s.setId(UUID.randomUUID());
                            s.onCreate();
                            shares.add(s);
                        }
                        yield s;
                    }
                    case "findBySplitExpenseId" -> {
                        UUID eid = (UUID) args[0];
                        yield shares.stream().filter(s -> s.getSplitExpenseId().equals(eid)).toList();
                    }
                    case "findBySplitExpenseIdAndParticipantId" -> {
                        UUID eid = (UUID) args[0];
                        UUID pid = (UUID) args[1];
                        yield shares.stream().filter(s -> s.getSplitExpenseId().equals(eid) && s.getParticipantId().equals(pid)).findFirst();
                    }
                    case "deleteBySplitExpenseId" -> {
                        UUID eid = (UUID) args[0];
                        shares.removeIf(s -> s.getSplitExpenseId().equals(eid));
                        yield null;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitShareRepository method: " + method.getName());
                });
    }

    private SplitGroupRepository groupRepoProxy() {
        return (SplitGroupRepository) Proxy.newProxyInstance(
                SplitGroupRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupRepository.class},
                (proxy, method, args) -> Optional.empty());
    }

    private SplitGroupMemberRepository memberRepoProxy() {
        return (SplitGroupMemberRepository) Proxy.newProxyInstance(
                SplitGroupMemberRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupMemberRepository.class},
                (proxy, method, args) -> false);
    }

    private SplitPaymentRepository paymentRepoProxy() {
        return (SplitPaymentRepository) Proxy.newProxyInstance(
                SplitPaymentRepository.class.getClassLoader(),
                new Class<?>[]{SplitPaymentRepository.class},
                (proxy, method, args) -> {
                    if ("findBetween".equals(method.getName())) {
                        UUID a = (UUID) args[0];
                        UUID b = (UUID) args[1];
                        return payments.stream()
                                .filter(p -> (p.getPayerParticipantId().equals(a) && p.getPayeeParticipantId().equals(b))
                                        || (p.getPayerParticipantId().equals(b) && p.getPayeeParticipantId().equals(a)))
                                .toList();
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitPaymentRepository method: " + method.getName());
                });
    }

    private SplitIdempotencyKeyRepository idempotencyRepoProxy() {
        return (SplitIdempotencyKeyRepository) Proxy.newProxyInstance(
                SplitIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{SplitIdempotencyKeyRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "findByUserIdAndOperationAndIdempotencyKey" -> {
                        UUID uid = (UUID) args[0];
                        String op = (String) args[1];
                        String key = (String) args[2];
                        yield idempotencyKeys.stream()
                                .filter(k -> k.getUserId().equals(uid) && k.getOperation().equals(op) && k.getIdempotencyKey().equals(key))
                                .findFirst();
                    }
                    case "save" -> {
                        SplitIdempotencyKey k = (SplitIdempotencyKey) args[0];
                        idempotencyKeys.add(k);
                        yield k;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitIdempotencyKeyRepository method: " + method.getName());
                });
    }

    private SplitAuditLogRepository auditRepoProxy() {
        return (SplitAuditLogRepository) Proxy.newProxyInstance(
                SplitAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{SplitAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        SplitAuditLog log = (SplitAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitAuditLogRepository method: " + method.getName());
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
