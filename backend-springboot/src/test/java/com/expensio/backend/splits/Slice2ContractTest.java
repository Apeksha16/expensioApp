package com.expensio.backend.splits;

import com.expensio.backend.config.AppConfig;
import com.expensio.backend.splits.domain.SplitPaymentMethod;
import com.expensio.backend.splits.domain.SplitPaymentStatus;
import com.expensio.backend.splits.dto.*;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.time.LocalDate;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class Slice2ContractTest {

    private final ObjectMapper mapper = new AppConfig().objectMapper();

    @Test
    void serializedFriendDetailHistoryAndPaymentKeysMatchFrontendFixture() throws Exception {
        JsonNode fixture = mapper.readTree(Files.readString(fixturePath()));
        Instant now = Instant.parse("2026-12-07T10:00:00Z");
        LocalDate today = LocalDate.of(2026, 12, 7);
        UUID friendId = UUID.fromString("11111111-1111-1111-1111-111111111111");
        UUID groupId = UUID.fromString("22222222-2222-2222-2222-222222222222");

        FriendGroupBalanceDto groupBalance = new FriendGroupBalanceDto(
                groupId,
                "Goa Trip",
                15_000L,
                FriendBalanceDirection.THEY_OWE
        );
        ObjectNode groupJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(groupBalance));
        assertEquals(keySet(fixture.get("friendGroupBalanceKeys")), fieldNames(groupJson));

        FriendDetailResponse detail = new FriendDetailResponse(
                friendId,
                "Aarav",
                "aarav",
                "avatar_1",
                false,
                "ACCEPTED",
                true,
                25_000L,
                FriendBalanceDirection.THEY_OWE,
                "INR",
                10_000L,
                0L,
                0L,
                List.of(groupBalance)
        );
        ObjectNode detailJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(detail));
        assertEquals(keySet(fixture.get("friendDetailKeys")), fieldNames(detailJson));

        FriendHistoryItemDto historyItem = new FriendHistoryItemDto(
                UUID.fromString("33333333-3333-3333-3333-333333333333"),
                FriendHistoryItemType.EXPENSE,
                "Dinner",
                50_000L,
                "INR",
                25_000L,
                25_000L,
                25_000L,
                friendId,
                "Aarav",
                groupId,
                "Goa Trip",
                "Food",
                null,
                null,
                "Split evenly",
                today,
                now,
                false
        );
        ObjectNode itemJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(historyItem));
        assertEquals(keySet(fixture.get("friendHistoryItemKeys")), fieldNames(itemJson));

        FriendHistoryPageDto page = new FriendHistoryPageDto(List.of(historyItem), "cursor_1", true);
        ObjectNode pageJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(page));
        assertEquals(keySet(fixture.get("friendHistoryPageKeys")), fieldNames(pageJson));

        SplitPaymentDto payment = new SplitPaymentDto(
                UUID.fromString("44444444-4444-4444-4444-444444444444"),
                groupId,
                friendId,
                "Aarav",
                UUID.fromString("55555555-5555-5555-5555-555555555555"),
                "Pranav",
                10_000L,
                "INR",
                SplitPaymentMethod.UPI,
                SplitPaymentStatus.CONFIRMED,
                true,
                false,
                null,
                null,
                "Settled",
                today,
                null,
                now
        );
        ObjectNode paymentJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(payment));
        assertEquals(keySet(fixture.get("splitPaymentKeys")), fieldNames(paymentJson));

        for (FriendBalanceDirection dir : FriendBalanceDirection.values()) {
            assertTrue(keySet(fixture.get("directions")).contains(dir.name()));
        }
        for (FriendHistoryItemType type : FriendHistoryItemType.values()) {
            assertTrue(keySet(fixture.get("historyItemTypes")).contains(type.name()));
        }
        for (SplitPaymentMethod method : SplitPaymentMethod.values()) {
            assertTrue(keySet(fixture.get("paymentMethods")).contains(method.name()));
        }
    }

    private static Path fixturePath() {
        Path direct = Path.of("frontend/src/services/api/contract/slice2-wire.json");
        if (Files.exists(direct)) {
            return direct;
        }
        return Path.of("../frontend/src/services/api/contract/slice2-wire.json");
    }

    private static Set<String> keySet(JsonNode arrayNode) {
        Set<String> keys = new HashSet<>();
        arrayNode.forEach(item -> keys.add(item.asText()));
        return keys;
    }

    private static Set<String> fieldNames(ObjectNode objectNode) {
        Set<String> names = new HashSet<>();
        objectNode.fieldNames().forEachRemaining(names::add);
        return names;
    }
}
