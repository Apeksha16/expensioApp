package com.expensio.backend.emis;

import com.expensio.backend.emis.config.EmisProperties;
import com.expensio.backend.emis.controller.EmiController;
import com.expensio.backend.emis.domain.*;
import com.expensio.backend.emis.repository.*;
import com.expensio.backend.emis.service.EmiPaymentService;
import com.expensio.backend.emis.service.EmiPlanService;
import com.expensio.backend.exception.GlobalExceptionHandler;
import com.expensio.backend.friends.config.FriendsRateLimiter;
import com.expensio.backend.security.RequestIdFilter;
import com.expensio.backend.security.UserPrincipal;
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
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class EmisLifecycleAndPaymentTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");

    private final Map<UUID, EmiPlan> plans = new ConcurrentHashMap<>();
    private final Map<UUID, EmiInstallment> installments = new ConcurrentHashMap<>();
    private final Map<UUID, EmiPayment> payments = new ConcurrentHashMap<>();
    private final List<EmiIdempotencyKey> idempotencyKeys = new ArrayList<>();
    private final List<EmiAuditLog> auditLogs = new ArrayList<>();
    private final List<EmiOutboxEvent> outboxEvents = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
    private final ObjectMapper objectMapper = new ObjectMapper();

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        plans.clear();
        installments.clear();
        payments.clear();
        idempotencyKeys.clear();
        auditLogs.clear();
        outboxEvents.clear();
        activeCaller.set(USER_A);

        Clock fixedClock = Clock.fixed(Instant.parse("2026-02-28T06:00:00Z"), ZoneOffset.UTC);
        EmisProperties props = new EmisProperties();
        FriendsRateLimiter rateLimiter = new FriendsRateLimiter();

        EmiPlanRepository planRepo = planRepoProxy();
        EmiInstallmentRepository instRepo = installmentRepoProxy();
        EmiPaymentRepository payRepo = paymentRepoProxy();
        EmiAuditLogRepository auditRepo = auditRepoProxy();

        EmiPlanService planService = new EmiPlanService(
                planRepo, instRepo, payRepo, auditRepo, props, rateLimiter, fixedClock);
        EmiPaymentService paymentService = new EmiPaymentService(
                planRepo, instRepo, payRepo, idempotencyRepoProxy(), auditRepo, outboxRepoProxy(),
                planService, props, rateLimiter, fixedClock);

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

        mockMvc = MockMvcBuilders.standaloneSetup(new EmiController(planService, paymentService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Creates clamped schedule, records idempotent payments to COMPLETED, and reopens on reversal")
    void schedulePaymentsCompletionAndReversal_WorkCorrectly() throws Exception {
        MvcResult createRes = mockMvc.perform(post("/api/v1/emis")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "title": "MacBook EMI",
                                  "category": "Electronics",
                                  "monthlyAmountMinor": 1025000,
                                  "dueDay": 31,
                                  "totalMonths": 3,
                                  "firstInstallmentMonth": "2026-01",
                                  "timezone": "Asia/Kolkata",
                                  "historicalPaidCount": 1
                                }
                                """))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.lastInstallmentMonth").value("2026-03"))
                .andExpect(jsonPath("$.paidCount").value(1))
                .andExpect(jsonPath("$.remainingCount").value(2))
                .andExpect(jsonPath("$.nextDueDate").value("2026-02-28"))
                .andReturn();

        String emiId = objectMapper.readTree(createRes.getResponse().getContentAsString()).get("id").asText();

        // Installments timeline: seq 1 HISTORICAL_PAID, seq 2 DUE (2026-02-28), seq 3 UPCOMING (2026-03-31)
        MvcResult instRes = mockMvc.perform(get("/api/v1/emis/" + emiId + "/installments"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(3))
                .andExpect(jsonPath("$[0].status").value("HISTORICAL_PAID"))
                .andExpect(jsonPath("$[1].dueDate").value("2026-02-28"))
                .andExpect(jsonPath("$[1].status").value("DUE"))
                .andExpect(jsonPath("$[2].dueDate").value("2026-03-31"))
                .andExpect(jsonPath("$[2].status").value("UPCOMING"))
                .andReturn();

        JsonNode instArr = objectMapper.readTree(instRes.getResponse().getContentAsString());
        String inst2Id = instArr.get(1).get("id").asText();
        String inst3Id = instArr.get(2).get("id").asText();

        // Record installment 2 payment with Idempotency-Key
        String payBody = """
                {
                  "paymentMethod": "UPI",
                  "note": "Feb installment"
                }
                """;
        MvcResult pay2Res = mockMvc.perform(post("/api/v1/emis/" + emiId + "/installments/" + inst2Id + "/payments")
                        .header("Idempotency-Key", "emi-idem-2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.payment.amountMinor").value(1025000))
                .andExpect(jsonPath("$.installment.status").value("PAID"))
                .andExpect(jsonPath("$.plan.status").value("ACTIVE"))
                .andReturn();

        String pay2Id = objectMapper.readTree(pay2Res.getResponse().getContentAsString()).get("payment").get("id").asText();

        // Idempotent replay returns same payment ID
        mockMvc.perform(post("/api/v1/emis/" + emiId + "/installments/" + inst2Id + "/payments")
                        .header("Idempotency-Key", "emi-idem-2")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.payment.id").value(pay2Id));

        // Duplicate attempt with new key -> 409 ALREADY_PAID
        mockMvc.perform(post("/api/v1/emis/" + emiId + "/installments/" + inst2Id + "/payments")
                        .header("Idempotency-Key", "emi-idem-2-dup")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isConflict())
                .andExpect(jsonPath("$.code").value("ALREADY_PAID"));

        // Pay final installment 3 -> plan becomes COMPLETED
        MvcResult pay3Res = mockMvc.perform(post("/api/v1/emis/" + emiId + "/installments/" + inst3Id + "/payments")
                        .header("Idempotency-Key", "emi-idem-3")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(payBody))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.plan.status").value("COMPLETED"))
                .andExpect(jsonPath("$.plan.remainingCount").value(0))
                .andReturn();

        String pay3Id = objectMapper.readTree(pay3Res.getResponse().getContentAsString()).get("payment").get("id").asText();

        // Reverse payment 3 -> plan reopens to ACTIVE
        mockMvc.perform(post("/api/v1/emis/" + emiId + "/payments/" + pay3Id + "/reverse")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                { "reason": "Wrong installment selected" }
                                """))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.payment.status").value("REVERSED"))
                .andExpect(jsonPath("$.plan.status").value("ACTIVE"))
                .andExpect(jsonPath("$.installment.status").value("UPCOMING"));

        // Summary & due endpoints
        mockMvc.perform(get("/api/v1/emis/summary").param("month", "2026-02"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.monthlyCommitmentMinor").value(1025000))
                .andExpect(jsonPath("$.paidMinor").value(1025000));

        mockMvc.perform(get("/api/v1/emis/due").param("from", "2026-03-01").param("to", "2026-04-01"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1));

        // Cross-user access -> 404
        activeCaller.set(USER_B);
        mockMvc.perform(get("/api/v1/emis/" + emiId))
                .andExpect(status().isNotFound());
        assertThat(outboxEvents).anyMatch(e -> "EMI_PAYMENT_REVERSED".equals(e.getEventType()));
    }

    private EmiPlanRepository planRepoProxy() {
        return (EmiPlanRepository) Proxy.newProxyInstance(
                EmiPlanRepository.class.getClassLoader(),
                new Class<?>[]{EmiPlanRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        EmiPlan p = (EmiPlan) args[0];
                        if (p.getId() == null) p.setId(UUID.randomUUID());
                        p.onCreate();
                        plans.put(p.getId(), p);
                        yield p;
                    }
                    case "findByUserIdAndDeletedAtIsNullOrderByCreatedAtDesc" -> {
                        UUID uid = (UUID) args[0];
                        yield plans.values().stream().filter(p -> p.getUserId().equals(uid) && !p.isDeleted()).toList();
                    }
                    case "findByUserIdAndStatusAndDeletedAtIsNullOrderByCreatedAtDesc" -> {
                        UUID uid = (UUID) args[0];
                        EmiPlanStatus st = (EmiPlanStatus) args[1];
                        yield plans.values().stream()
                                .filter(p -> p.getUserId().equals(uid) && p.getStatus() == st && !p.isDeleted())
                                .toList();
                    }
                    case "findByIdAndUserIdAndDeletedAtIsNull", "findByIdAndUserIdForUpdate" -> {
                        UUID id = (UUID) args[0];
                        UUID uid = (UUID) args[1];
                        yield Optional.ofNullable(plans.get(id)).filter(p -> p.getUserId().equals(uid) && !p.isDeleted());
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented EmiPlanRepository method: " + method.getName());
                });
    }

    private EmiInstallmentRepository installmentRepoProxy() {
        Comparator<EmiInstallment> bySeq = Comparator.comparingInt(EmiInstallment::getSequenceNumber);
        return (EmiInstallmentRepository) Proxy.newProxyInstance(
                EmiInstallmentRepository.class.getClassLoader(),
                new Class<?>[]{EmiInstallmentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        EmiInstallment i = (EmiInstallment) args[0];
                        if (i.getId() == null) i.setId(UUID.randomUUID());
                        i.onCreate();
                        installments.put(i.getId(), i);
                        yield i;
                    }
                    case "findByEmiIdOrderBySequenceNumberAsc" -> {
                        UUID eid = (UUID) args[0];
                        yield installments.values().stream().filter(i -> i.getEmiId().equals(eid)).sorted(bySeq).toList();
                    }
                    case "findByEmiIdInOrderBySequenceNumberAsc" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        yield installments.values().stream().filter(i -> ids.contains(i.getEmiId())).sorted(bySeq).toList();
                    }
                    case "findByIdAndEmiIdForUpdate" -> {
                        UUID id = (UUID) args[0];
                        UUID eid = (UUID) args[1];
                        yield Optional.ofNullable(installments.get(id)).filter(i -> i.getEmiId().equals(eid));
                    }
                    case "findByEmiIdInAndDueDateBetweenOrderByDueDateAsc" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        LocalDate from = (LocalDate) args[1];
                        LocalDate to = (LocalDate) args[2];
                        yield installments.values().stream()
                                .filter(i -> ids.contains(i.getEmiId()) && !i.getDueDate().isBefore(from) && !i.getDueDate().isAfter(to))
                                .sorted(Comparator.comparing(EmiInstallment::getDueDate))
                                .toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented EmiInstallmentRepository method: " + method.getName());
                });
    }

    private EmiPaymentRepository paymentRepoProxy() {
        return (EmiPaymentRepository) Proxy.newProxyInstance(
                EmiPaymentRepository.class.getClassLoader(),
                new Class<?>[]{EmiPaymentRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        EmiPayment p = (EmiPayment) args[0];
                        if (p.getId() == null) p.setId(UUID.randomUUID());
                        p.onCreate();
                        payments.put(p.getId(), p);
                        yield p;
                    }
                    case "findById" -> Optional.ofNullable(payments.get(args[0]));
                    case "findByInstallmentIdAndStatus" -> {
                        UUID iid = (UUID) args[0];
                        EmiPaymentStatus st = (EmiPaymentStatus) args[1];
                        yield payments.values().stream()
                                .filter(p -> p.getInstallmentId().equals(iid) && p.getStatus() == st)
                                .findFirst();
                    }
                    case "findByEmiIdAndStatus" -> {
                        UUID eid = (UUID) args[0];
                        EmiPaymentStatus st = (EmiPaymentStatus) args[1];
                        yield payments.values().stream()
                                .filter(p -> p.getEmiId().equals(eid) && p.getStatus() == st)
                                .toList();
                    }
                    case "findByEmiIdInAndStatus" -> {
                        @SuppressWarnings("unchecked")
                        Collection<UUID> ids = (Collection<UUID>) args[0];
                        EmiPaymentStatus st = (EmiPaymentStatus) args[1];
                        yield payments.values().stream()
                                .filter(p -> ids.contains(p.getEmiId()) && p.getStatus() == st)
                                .toList();
                    }
                    case "findByEmiIdOrderByCreatedAtDesc" -> {
                        UUID eid = (UUID) args[0];
                        Pageable pageable = (Pageable) args[1];
                        yield payments.values().stream().filter(p -> p.getEmiId().equals(eid)).limit(pageable.getPageSize()).toList();
                    }
                    case "findByIdAndEmiIdAndUserId" -> {
                        UUID pid = (UUID) args[0];
                        UUID eid = (UUID) args[1];
                        UUID uid = (UUID) args[2];
                        yield Optional.ofNullable(payments.get(pid))
                                .filter(p -> p.getEmiId().equals(eid) && p.getUserId().equals(uid));
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented EmiPaymentRepository method: " + method.getName());
                });
    }

    private EmiIdempotencyKeyRepository idempotencyRepoProxy() {
        return (EmiIdempotencyKeyRepository) Proxy.newProxyInstance(
                EmiIdempotencyKeyRepository.class.getClassLoader(),
                new Class<?>[]{EmiIdempotencyKeyRepository.class},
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
                        EmiIdempotencyKey k = (EmiIdempotencyKey) args[0];
                        idempotencyKeys.add(k);
                        yield k;
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented EmiIdempotencyKeyRepository method: " + method.getName());
                });
    }

    private EmiAuditLogRepository auditRepoProxy() {
        return (EmiAuditLogRepository) Proxy.newProxyInstance(
                EmiAuditLogRepository.class.getClassLoader(),
                new Class<?>[]{EmiAuditLogRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        EmiAuditLog log = (EmiAuditLog) args[0];
                        auditLogs.add(log);
                        return log;
                    }
                    throw new UnsupportedOperationException("Unimplemented EmiAuditLogRepository method: " + method.getName());
                });
    }

    private EmiOutboxEventRepository outboxRepoProxy() {
        return (EmiOutboxEventRepository) Proxy.newProxyInstance(
                EmiOutboxEventRepository.class.getClassLoader(),
                new Class<?>[]{EmiOutboxEventRepository.class},
                (proxy, method, args) -> {
                    if ("save".equals(method.getName())) {
                        EmiOutboxEvent evt = (EmiOutboxEvent) args[0];
                        outboxEvents.add(evt);
                        return evt;
                    }
                    throw new UnsupportedOperationException("Unimplemented EmiOutboxEventRepository method: " + method.getName());
                });
    }
}
