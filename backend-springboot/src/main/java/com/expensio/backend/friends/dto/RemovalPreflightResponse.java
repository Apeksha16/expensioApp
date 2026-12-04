package com.expensio.backend.friends.dto;

import com.fasterxml.jackson.annotation.JsonInclude;

@JsonInclude(JsonInclude.Include.NON_NULL)
public record RemovalPreflightResponse(
        boolean canRemove,
        boolean blockedByDebt,
        double unsettledAmount,
        String reason,
        String code,
        String splitTitle
) {
    public static RemovalPreflightResponse allowed() {
        return new RemovalPreflightResponse(true, false, 0, null, null, null);
    }

    public static RemovalPreflightResponse blocked(String code, String reason) {
        return blocked(code, reason, 0, null);
    }

    public static RemovalPreflightResponse blocked(
            String code,
            String reason,
            double unsettledAmount,
            String splitTitle
    ) {
        return new RemovalPreflightResponse(false, true, unsettledAmount, reason, code, splitTitle);
    }
}
