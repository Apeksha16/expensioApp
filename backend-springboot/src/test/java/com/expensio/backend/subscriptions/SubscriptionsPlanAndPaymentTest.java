package com.expensio.backend.subscriptions;

import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.expenses.domain.Expense;
import com.expensio.backend.expenses.repository.ExpenseRepository;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.subscriptions.config.SubscriptionsProperties;
import com.expensio.backend.subscriptions.controller.SubscriptionController;
import com.expensio.backend.subscriptions.domain.*;
import com.expensio.backend.subscriptions.repository.*;
import com.expensio.backend.subscriptions.service.SubscriptionPaymentService;
import com.expensio.backend.subscriptions.service.SubscriptionService;
import com.fasterxml.jackson.databind.JsonNode;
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
import java.time.YearMonth;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SubscriptionsPlanAndPaymentTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, Subscription> subscriptions = new ConcurrentHashMap<>();
    private final Map<UUID, SubscriptionPayment> payments = new ConcurrentHashMap<>();
    private final Map<UUID, Expense> expenses = new ConcurrentHashMap<>();
    private final List<SubscriptionIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<SubscriptionAuditLog> auditLogs = new ArrayList<>();
    private final List<SubscriptionOutboxEvent> outboxEvents = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
    private final ObjectMapper objectMapper = new ObjectMapper();

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        subscriptions.clear();
        payments.clear();
        expenses.clear();
        idempotencyKeys.clear();
        auditLogs.clear();
        outboxEvents.clear();
        activeCaller.set(USER_A);

        Clock fixedClock = Clock.fixed(Instant.parse("2026-02-10T10:00:00Z"), ZoneOffset.UTC);
        SubscriptionsProperties props = new SubscriptionsProperties();
        FriendsRateLimiter rateLimiter = new FriendsRateLimiter();

        SubscriptionRepository subRepo = subRepoProxy();
        SubscriptionPaymentRepository payRepo = paymentRepoProxy();
        SubscriptionAuditLogRepository auditRepo = auditRepoProxy();

        SubscriptionService subscriptionService = new SubscriptionService(
                subRepo, payRepo, auditRepo, props, rateLimiter, fixedClock);
        SubscriptionPaymentService paymentService = new SubscriptionPaymentService(
                subRepo, payRepo, idempotencyRepoProxy(), auditRepo, outboxRepoProxy(),
                expenseRepoProxy(), subscriptionService, props, rateLimiter, fixedClock);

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

        mockMvc = MockMvcBuilders.standaloneSetup(new SubscriptionController(subscriptionService, paymentService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Clamps day-31 billing in February (non-leap & leap) and computes monthly total")
    void billingDayClamping_AndOwnership() throws Exception {
        assertThat(SubscriptionService.clampDueDate(YearMonth.of(2026, 2), (short) 31))
                .isEqualTo(LocalDate.of(2026, 2, 28));
        assertThat(SubscriptionService.clampDueDate(YearMonth.of(2024, 2), (short) 31))
                .isEqualTo(LocalDate.of(2024, 2, 29));

        MvcResult created = mockMvc.perform(post("/api/v1/subscriptions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Netflix",
                                  "amountMinor": 49900,
                                  "category": "Entertainment",
                                  "billingDay": 31,
                                  "billingTimezone": "Asia/Kolkata"
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.effectiveDueDate").value("2026-02-28"))
                .andExpect(jsonPath("$.currentMonthStatus").value("UPCOMING"))
                .andReturn();

        String subId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();

        // Cross-user access returns 404
        activeCaller.set(USER_B);
        mockMvc.perform(get("/api/v1/subscriptions/" + subId))
                .andExpect(status().isNotFound());
    }

    @Test
    @DisplayName("Mark-paid creates linked expense atomically, enforces idempotency/ALREADY_PAID, and voiding reconciles state")
    void markPaidIdempotencyAndVoid_WorkAtomically() throws Exception {
        MvcResult created = mockMvc.perform(post("/api/v1/subscriptions")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "Spotify",
                                  "amountMinor": 11900,
                                  "billingDay": 15,
                                  "billingTimezone": "Asia/Kolkata"
                                }
                                """))
                .andExpect(status().isCreated())
                .andReturn();

        String subId = objectMapper.readTree(created.getResponse().getContentAsString()).get("id").asText();

        String payBody = """
                {
                  "billingMonth": "2026-02",
                  "paymentMethod": "DEBIT_CARD"
                }
                """;

        MvcResult payRes = mockMvc.perform(post("/api/v1/subscriptions/" + subId + "/payments")
                        .header("Idempotency-Key", "sub-idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.payment.status").value("CONFIRMED"))
                .andExpect(jsonPath("$.subscription.currentMonthStatus").value("PAID"))
                .andExpect(jsonPath("$.subscription.lastPaidMonth").value("2026-02"))
                .andExpect(jsonPath("$.subscription.nextBillingDate").value("2026-03-15"))
                .andReturn();

        JsonNode payJson = objectMapper.readTree(payRes.getResponse().getContentAsString());
        String paymentId = payJson.get("payment").get("id").asText();
        UUID expenseId = UUID.fromString(payJson.get("payment").get("expenseId").asText());

        assertThat(expenses.get(expenseId)).isNotNull();
        assertThat(expenses.get(expenseId).getAmountMinor()).isEqualTo(11900L);

        // Replay with same Idempotency-Key returns same payment without duplicate expense
        mockMvc.perform(post("/api/v1/subscriptions/" + subId + "/payments")
                        .header("Idempotency-Key", "sub-idem-1")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.payment.id").value(paymentId));
        assertThat(expenses).hasSize(1);

        // Duplicate payment without same key -> 409 ALREADY_PAID
        mockMvc.perform(post("/api/v1/subscriptions/" + subId + "/payments")
                        .header("Idempotency-Key", "sub-idem-2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_PAID"));

        // Monthly total still includes paid subscription
        mockMvc.perform(get("/api/v1/subscriptions"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.monthlyTotalMinor").value(11900));

        // Voiding payment soft-deletes linked expense and reverts subscription to UPCOMING
        mockMvc.perform(post("/api/v1/subscriptions/" + subId + "/payments/" + paymentId + "/void"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.payment.status").value("VOIDED"))
                .andExpect(jsonPath("$.subscription.currentMonthStatus").value("UPCOMING"))
                .andExpect(jsonPath("$.subscription.lastPaidMonth").doesNotExist());
        assertThat(expenses.get(expenseId).isDeleted()).isTrue();
    }

    private SubscriptionRepository subRepoProxy() {
        return (SubscriptionRepository) Proxy.newProxyInstance(
                SubscriptionRepository.class.getClassLoader(),
                new Class<?>[]{SubscriptionRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        Subscription s = (Subscription) args[0];
                        if (s.getId() == null) s.setId(UUID.randomUUID());
                        s.onCreate();
                        subscriptions.put(s.getId(), s);
                        yield s;
                    }
                    case "findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc" -> {
                        UUID uid = (UUID) args[0];
                        yield subscriptions.values().stream()
                                .filter(s -> s.getUserId().equals(uid) && !s.isDeleted())
                                .toList();
                    }
                    case "findByIdAndUserIdAndDeletedAtIsNull", "findByIdAndUserIdForUpdate" -> {
                        UUID id = (UUID) args[0];
                        UUID uid = (UUID) args[1];
                        yield Optional.ofNullable(subscriptions.get(id))
                                .filter(s -> s.getUserId().equals(uid) && !s.isDeleted());
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SubscriptionRepository method: " + method.getName());
                });
    }

    private SubscriptionPaymentRepository paymentRepoProxy() {
        return (SubscriptionPaymentRepository) Proxy.newProxyInstance(
                SubscriptionPaymentRepository.class.getClassLoader(),
                new Class<?>[]{SubscriptionPaymentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        SubscriptionPayment p = (SubscriptionPayment) args[0];
                        if (p.getId() == null) p.setId(UUID.randomUUID());
                        p.onCreate();
                        payments.put(p.getId(), p);
                        yield p;
                    }
                    case "findById" -> Optional.ofNullable(payments.get(args[0]));
                    case "findBySubscriptionIdAndBillingMonthAndStatus" -> {
                        UUID sid = (UUID) args[0];
                        String month = (String) args[1];
                        SubscriptionPaymentStatus st = (SubscriptionPaymentStatus) args[2];
                        yield payments.values().stream()
                                .filter(p -> p.getSubscriptionId().equals(sid) && p.getBillingMonth().equals(month) && p.getStatus() == st)
                                .findFirst();
                    }
                    case "findBySubscriptionIdInAndBillingMonthAndStatus" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        String month = (String) args[1];
                        SubscriptionPaymentStatus st = (SubscriptionPaymentStatus) args[2];
                        yield payments.values().stream()
                                .filter(p -> ids.contains(p.getSubscriptionId()) && p.getBillingMonth().equals(month) && p.getStatus() == st)
                                .toList();
                    }
                    case "findBySubscriptionIdOrderByCreatedAtDesc" -> {
                        UUID sid = (UUID) args[0];
                        Pageable pageable = (Pageable) args[1];
                        yield payments.values().stream()
                                .filter(p -> p.getSubscriptionId().equals(sid))
                                .limit(pageable.getPageSize())
                                .toList();
                    }
                    case "findByIdAndSubscriptionIdAndUserId" -> {
                        UUID pid = (UUID) args[0];
                        UUID sid = (UUID) args[1];
                        UUID uid = (UUID) args[2];
                        yield Optional.ofNullable(payments.get(pid))
                                .filter(p -> p.getSubscriptionId().equals(sid) && p.getUserId().equals(uid));
                    }
                    case "findBySubscriptionIdAndStatusOrderByBillingMonthDesc" -> {
                        UUID sid = (UUID) args[0];
                        SubscriptionPaymentStatus st = (SubscriptionPaymentStatus) args[1];
                        yield payments.values().stream()
                                .filter(p -> p.getSubscriptionId().equals(sid) && p.getStatus() == st)
                                .sorted(Comparator.comparing(SubscriptionPayment::getBillingMonth).reversed())
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SubscriptionPaymentRepository method: " + method.getName());
                });
    }

    private SubscriptionIdempotencyKeyRepository idempotencyRepoProxy() {
        return (SubscriptionIdempotencyKeyRepository) Proxy.newProxyInstance(
                SubscriptionIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{SubscriptionIdempotencyKeyRepository.class},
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
                        SubscriptionIdempotencyKey k = (SubscriptionIdempotencyKey) args[0];
                        idempotencyKeys.add(k);
                        yield k;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SubscriptionIdempotencyKeyRepository method: " + method.getName());
                });
    }

    private SubscriptionAuditLogRepository auditRepoProxy() {
        return (SubscriptionAuditLogRepository) Proxy.newProxyInstance(
                SubscriptionAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{SubscriptionAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        SubscriptionAuditLog log = (SubscriptionAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException("Unimplemented SubscriptionAuditLogRepository method: " + method.getName());
                });
    }

    private SubscriptionOutboxEventRepository outboxRepoProxy() {
        return (SubscriptionOutboxEventRepository) Proxy.newProxyInstance(
                SubscriptionOutboxEventRepository.class.getClassLoader(),
                new Class<?>[]{SubscriptionOutboxEventRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        SubscriptionOutboxEvent evt = (SubscriptionOutboxEvent) args[0];
                        outboxEvents.add(evt);
                        return evt;
                    }
                    throw new UnsupportedOperationException("Unimplemented SubscriptionOutboxEventRepository method: " + method.getName());
                });
    }

    private ExpenseRepository expenseRepoProxy() {
        return (ExpenseRepository) Proxy.newProxyInstance(
                ExpenseRepository.class.getClassLoader(),
                new Class<?>[]{ExpenseRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        Expense e = (Expense) args[0];
                        if (e.getId() == null) e.setId(UUID.randomUUID());
                        e.onCreate();
                        expenses.put(e.getId(), e);
                        yield e;
                    }
                    case "findByIdAndDeletedAtIsNull" -> Optional.ofNullable(expenses.get(args[0]))
                            .filter(e -> !e.isDeleted());
                    default -> throw new UnsupportedOperationException("Unimplemented ExpenseRepository method: " + method.getName());
                });
    }
}
