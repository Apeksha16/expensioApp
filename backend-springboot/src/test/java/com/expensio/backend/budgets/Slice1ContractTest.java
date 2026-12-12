package com.expensio.backend.budgets;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.domain.PaceStatus;
import com.expensio.backend.budgets.dto.BudgetItemDto;
import com.expensio.backend.budgets.dto.BudgetStatus;
import com.expensio.backend.config.AppConfig;
import com.expensio.backend.notifications.dto.NotificationItemDto;
import com.expensio.backend.notifications.dto.NotificationPageDto;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.node.ObjectNode;
import org.junit.jupiter.api.Test;

import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class Slice1ContractTest {

    private final ObjectMapper mapper = new AppConfig().objectMapper();

    @Test
    void serializedBudgetAndNotificationKeysMatchTheFrontendFixture() throws Exception {
        JsonNode fixture = mapper.readTree(Files.readString(fixturePath()));
        Instant now = Instant.parse("2026-12-06T06:00:00Z");
        BudgetItemDto budget = new BudgetItemDto(
                UUID.fromString("11111111-1111-1111-1111-111111111111"),
                "Food",
                "food",
                "food",
                10_000L,
                8_000L,
                2_000L,
                0L,
                80,
                80,
                BudgetStatus.NEAR_LIMIT,
                "INR",
                BudgetSource.INCOME,
                12,
                2026,
                false,
                null,
                now,
                now,
                80,
                26,
                50L,
                12_345L,
                PaceStatus.WARNING
        );
        ObjectNode budgetJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(budget));
        assertEquals(keySet(fixture.get("budgetItemKeys")), fieldNames(budgetJson));
        assertEquals(50, budgetJson.get("safeToSpendMinorPerDay").asLong());
        assertEquals("WARNING", budgetJson.get("paceStatus").asText());

        NotificationItemDto item = new NotificationItemDto(
                UUID.fromString("22222222-2222-2222-2222-222222222222"),
                "BUDGET_THRESHOLD",
                "Food reached 80%",
                "Food has used 80% of this month's budget.",
                "{\"budgetId\":\"11111111-1111-1111-1111-111111111111\",\"threshold\":80,\"month\":12,\"year\":2026}",
                null,
                now
        );
        ObjectNode itemJson = (ObjectNode) mapper.readTree(mapper.writeValueAsString(item));
        assertEquals(keySet(fixture.get("notificationItemKeys")), fieldNames(itemJson));
        assertTrue(itemJson.get("data").isTextual());
        assertEquals(keySet(fixture.get("alertDataKeys")), fieldNames((ObjectNode) mapper.readTree(itemJson.get("data").asText())));

        NotificationPageDto page = new NotificationPageDto(java.util.List.of(item), "cursor", true, 1);
        assertEquals(keySet(fixture.get("notificationPageKeys")), fieldNames((ObjectNode) mapper.readTree(mapper.writeValueAsString(page))));

        ObjectNode unread = mapper.createObjectNode().put("unreadCount", 1);
        assertEquals(keySet(fixture.get("unreadCountKeys")), fieldNames(unread));
    }

    private static Path fixturePath() {
        Path direct = Path.of("..", "frontend", "src", "services", "api", "contract", "slice1-wire.json");
        if (Files.exists(direct)) {
            return direct;
        }
        return Path.of("frontend", "src", "services", "api", "contract", "slice1-wire.json");
    }

    private static Set<String> keySet(JsonNode array) {
        Set<String> keys = new HashSet<>();
        array.forEach(node -> keys.add(node.asText()));
        return keys;
    }

    private static Set<String> fieldNames(ObjectNode node) {
        Set<String> names = new HashSet<>();
        node.fieldNames().forEachRemaining(names::add);
        return names;
    }
}
