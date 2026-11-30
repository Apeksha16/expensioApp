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
import com.expensio.backend.splits.controller.SplitGroupController;
import com.expensio.backend.splits.domain.*;
import com.expensio.backend.splits.repository.*;
import com.expensio.backend.splits.service.SplitGroupService;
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
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

class SplitsGroupServiceAndControllerTest {

    private static final UUID USER_A = UUID.fromString("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa");
    private static final UUID USER_B = UUID.fromString("bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb");
    private static final UUID GUEST_G = UUID.fromString("99999999-9999-9999-9999-999999999999");

    private final Map<UUID, User> users = new ConcurrentHashMap<>();
    private final Map<UUID, Participant> participants = new ConcurrentHashMap<>();
    private final Map<UUID, GuestProfile> guests = new ConcurrentHashMap<>();
    private final List<Friendship> friendships = new ArrayList<>();
    private final Map<UUID, SplitGroup> groups = new ConcurrentHashMap<>();
    private final List<SplitGroupMember> groupMembers = new ArrayList<>();
    private final List<SplitExpense> expenses = new ArrayList<>();
    private final List<SplitShare> shares = new ArrayList<>();
    private final List<SplitPayment> payments = new ArrayList<>();
    private final List<SplitAuditLog> auditLogs = new ArrayList<>();
    private final AtomicReference<UUID> activeCaller = new AtomicReference<>(USER_A);
    private final ObjectMapper objectMapper = new ObjectMapper();

    private MockMvc mockMvc;

    @BeforeEach
    void setUp() {
        users.clear();
        participants.clear();
        guests.clear();
        friendships.clear();
        groups.clear();
        groupMembers.clear();
        expenses.clear();
        shares.clear();
        payments.clear();
        auditLogs.clear();
        activeCaller.set(USER_A);

        seedUser(USER_A, "Alice");
        seedUser(USER_B, "Bob");

        participants.put(GUEST_G, new Participant(GUEST_G, ParticipantKind.GUEST));
        GuestProfile guest = new GuestProfile(GUEST_G, USER_A, "Guest Gary", "gary", "avatar_1");
        guests.put(GUEST_G, guest);

        friendships.add(new Friendship(USER_A, USER_B, FriendshipStatus.ACCEPTED));
        friendships.add(new Friendship(USER_A, GUEST_G, FriendshipStatus.ACCEPTED));

        SplitGroupMemberRepository memberRepo = memberRepoProxy();
        SplitParticipantResolver resolver = new SplitParticipantResolver(
                participantRepoProxy(),
                userRepoProxy(),
                guestRepoProxy(),
                friendshipRepoProxy(),
                memberRepo
        );

        SplitGroupService groupService = new SplitGroupService(
                groupRepoProxy(),
                memberRepo,
                expenseRepoProxy(),
                shareRepoProxy(),
                paymentRepoProxy(),
                auditRepoProxy(),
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

        mockMvc = MockMvcBuilders.standaloneSetup(new SplitGroupController(groupService))
                .setControllerAdvice(new GlobalExceptionHandler())
                .setCustomArgumentResolvers(principalResolver)
                .addFilters(new RequestIdFilter())
                .build();
    }

    @Test
    @DisplayName("Creates group with friend + guest, simplifies debts non-mutatingly, and soft-removes member")
    void groupLifecycleAndSimplify_WorkCorrectly() throws Exception {
        MvcResult createRes = mockMvc.perform(post("/api/v1/splits/groups")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("""
                                {
                                  "name": "Goa Trip",
                                  "description": "Weekend getaway",
                                  "memberParticipantIds": ["%s", "%s"]
                                }
                                """.formatted(USER_B, GUEST_G)))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Goa Trip"))
                .andExpect(jsonPath("$.members.length()").value(3))
                .andReturn();

        JsonNode json = objectMapper.readTree(createRes.getResponse().getContentAsString());
        UUID groupId = UUID.fromString(json.get("id").asText());

        // Seed expense: Alice paid 30000 split 10000 each (Alice, Bob, Guest)
        SplitExpense e1 = new SplitExpense(groupId, USER_A, USER_A, "Hotel", 30_000L, "INR",
                SplitMethod.EQUAL, LocalDate.of(2026, 11, 20), null, null, null);
        e1.setId(UUID.randomUUID());
        expenses.add(e1);
        shares.add(new SplitShare(e1.getId(), USER_A, 10_000L, null, null));
        shares.add(new SplitShare(e1.getId(), USER_B, 10_000L, null, null));
        shares.add(new SplitShare(e1.getId(), GUEST_G, 10_000L, null, null));

        // Seed expense: Bob paid 10000 for Bob + Guest (5000 each)
        SplitExpense e2 = new SplitExpense(groupId, USER_B, USER_B, "Snacks", 10_000L, "INR",
                SplitMethod.EQUAL, LocalDate.of(2026, 11, 20), null, null, null);
        e2.setId(UUID.randomUUID());
        expenses.add(e2);
        shares.add(new SplitShare(e2.getId(), USER_B, 5_000L, null, null));
        shares.add(new SplitShare(e2.getId(), GUEST_G, 5_000L, null, null));

        // Net: Alice +20000, Bob -5000, Guest -15000 -> Bob->Alice 5000, Guest->Alice 15000
        mockMvc.perform(get("/api/v1/splits/groups/" + groupId + "/simplify"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.suggestedTransfers.length()").value(2))
                .andExpect(jsonPath("$.calculatedAt").exists());

        // Soft remove Guest
        mockMvc.perform(delete("/api/v1/splits/groups/" + groupId + "/members/" + GUEST_G))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/v1/splits/groups/" + groupId))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.members.length()").value(2));
        assertThat(auditLogs).anyMatch(l -> "GROUP_MEMBER_REMOVED".equals(l.getAction()));
    }

    private void seedUser(UUID id, String name) {
        User u = new User(null, name.toLowerCase() + "@example.com", name);
        u.setId(id);
        users.put(id, u);
        participants.put(id, new Participant(id, ParticipantKind.USER));
    }

    private SplitGroupRepository groupRepoProxy() {
        return (SplitGroupRepository) Proxy.newProxyInstance(
                SplitGroupRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save", "saveAndFlush" -> {
                        SplitGroup g = (SplitGroup) args[0];
                        if (g.getId() == null) g.setId(UUID.randomUUID());
                        g.onCreate();
                        groups.put(g.getId(), g);
                        yield g;
                    }
                    case "findById" -> Optional.ofNullable(groups.get(args[0]));
                    case "findActiveByParticipantId" -> {
                        UUID pid = (UUID) args[0];
                        Set<UUID> gids = new HashSet<>();
                        for (SplitGroupMember m : groupMembers) {
                            if (m.getParticipantId().equals(pid) && m.isActive()) gids.add(m.getGroupId());
                        }
                        yield groups.values().stream().filter(g -> gids.contains(g.getId()) && g.getArchivedAt() == null).toList();
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitGroupRepository method: " + method.getName());
                });
    }

    private SplitGroupMemberRepository memberRepoProxy() {
        return (SplitGroupMemberRepository) Proxy.newProxyInstance(
                SplitGroupMemberRepository.class.getClassLoader(),
                new Class<?>[]{SplitGroupMemberRepository.class},
                (proxy, method, args) -> switch (method.getName()) {
                    case "save" -> {
                        SplitGroupMember m = (SplitGroupMember) args[0];
                        if (m.getId() == null) {
                            m.setId(UUID.randomUUID());
                            groupMembers.add(m);
                        }
                        yield m;
                    }
                    case "findByGroupIdAndLeftAtIsNull" -> {
                        UUID gid = (UUID) args[0];
                        yield groupMembers.stream().filter(m -> m.getGroupId().equals(gid) && m.isActive()).toList();
                    }
                    case "findByGroupIdAndParticipantId" -> {
                        UUID gid = (UUID) args[0];
                        UUID pid = (UUID) args[1];
                        yield groupMembers.stream().filter(m -> m.getGroupId().equals(gid) && m.getParticipantId().equals(pid)).findFirst();
                    }
                    case "existsByGroupIdAndParticipantIdAndLeftAtIsNull" -> {
                        UUID gid = (UUID) args[0];
                        UUID pid = (UUID) args[1];
                        yield groupMembers.stream().anyMatch(m -> m.getGroupId().equals(gid) && m.getParticipantId().equals(pid) && m.isActive());
                    }
                    default -> throw new UnsupportedOperationException("Unimplemented SplitGroupMemberRepository method: " + method.getName());
                });
    }

    private SplitExpenseRepository expenseRepoProxy() {
        return (SplitExpenseRepository) Proxy.newProxyInstance(
                SplitExpenseRepository.class.getClassLoader(),
                new Class<?>[]{SplitExpenseRepository.class},
                (proxy, method, args) -> {
                    if ("findByGroupIdAndStatusOrderByExpenseDateDescCreatedAtDesc".equals(method.getName())) {
                        UUID gid = (UUID) args[0];
                        SplitExpenseStatus st = (SplitExpenseStatus) args[1];
                        return expenses.stream().filter(e -> gid.equals(e.getGroupId()) && e.getStatus() == st).toList();
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitExpenseRepository method: " + method.getName());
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
                (proxy, method, args) -> {
                    if ("findByGroupIdOrderByCreatedAtDesc".equals(method.getName())) {
                        UUID gid = (UUID) args[0];
                        return payments.stream().filter(p -> gid.equals(p.getGroupId())).toList();
                    }
                    throw new UnsupportedOperationException("Unimplemented SplitPaymentRepository method: " + method.getName());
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
                (proxy, method, args) -> {
                    if ("findAllById".equals(method.getName())) {
                        @SuppressWarnings("unchecked")
                        Iterable<UUID> ids = (Iterable<UUID>) args[0];
                        List<GuestProfile> list = new ArrayList<>();
                        for (UUID id : ids) {
                            if (guests.containsKey(id)) list.add(guests.get(id));
                        }
                        return list;
                    }
                    if ("findById".equals(method.getName())) {
                        return Optional.ofNullable(guests.get(args[0]));
                    }
                    throw new UnsupportedOperationException("Unimplemented GuestRepository method: " + method.getName());
                });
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
