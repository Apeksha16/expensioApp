package com.expensio.backend.username;

import java.util.Locale;
import java.util.Set;

/**
 * Shared reserved-handle blocklist for profile usernames and guest usernames.
 */
public final class ReservedUsernames {

    private static final Set<String> RESERVED = Set.of(
            "admin", "administrator", "root", "system", "expensio", "support",
            "moderator", "help", "api", "auth", "null", "undefined", "guest",
            "superuser", "contact", "security", "test", "demo", "billing", "info"
    );

    private ReservedUsernames() {
    }

    public static boolean isReserved(String username) {
        if (username == null || username.isBlank()) {
            return false;
        }
        return RESERVED.contains(username.trim().toLowerCase(Locale.ROOT));
    }

    public static Set<String> all() {
        return RESERVED;
    }
}
