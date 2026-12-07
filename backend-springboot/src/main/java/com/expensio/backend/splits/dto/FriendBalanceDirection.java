package com.expensio.backend.splits.dto;

public enum FriendBalanceDirection {
    YOU_OWE,
    THEY_OWE,
    SETTLED;

    public static FriendBalanceDirection fromNetMinor(long netMinor) {
        if (netMinor > 0L) {
            return THEY_OWE;
        }
        if (netMinor < 0L) {
            return YOU_OWE;
        }
        return SETTLED;
    }
}
