package com.expensio.backend.splits.exception;

import org.springframework.http.HttpStatus;

public enum SplitErrorCode {
    GROUP_NOT_FOUND(HttpStatus.NOT_FOUND, "Split group not found"),
    GROUP_ACCESS_DENIED(HttpStatus.FORBIDDEN, "You are not an active member of this split group"),
    GROUP_ADMIN_REQUIRED(HttpStatus.FORBIDDEN, "Only a group admin can perform this action"),
    SPLIT_EXPENSE_NOT_FOUND(HttpStatus.NOT_FOUND, "Split expense not found"),
    SPLIT_EXPENSE_ACCESS_DENIED(HttpStatus.FORBIDDEN, "You do not have access to this split expense"),
    SPLIT_EXPENSE_NOT_OWNER(HttpStatus.FORBIDDEN, "Only the expense creator can edit or void this split expense"),
    SPLIT_EXPENSE_VOIDED(HttpStatus.CONFLICT, "Split expense is already voided"),
    SPLIT_EXPENSE_LOCKED_BY_PAYMENTS(HttpStatus.CONFLICT, "Cannot edit expense while confirmed payments exist; void and recreate instead"),
    INVALID_SPLIT_PARTICIPANT(HttpStatus.UNPROCESSABLE_ENTITY, "All participants must be eligible contacts, guests, or group members"),
    DUPLICATE_SPLIT_PARTICIPANT(HttpStatus.UNPROCESSABLE_ENTITY, "Duplicate participants are not allowed"),
    INVALID_SHARE_ALLOCATION(HttpStatus.UNPROCESSABLE_ENTITY, "Shares must reconcile exactly to the expense total"),
    SHARE_NOT_FOUND(HttpStatus.NOT_FOUND, "Share not found for caller"),
    PAYMENT_NOT_FOUND(HttpStatus.NOT_FOUND, "Split payment not found"),
    PAYMENT_ACCESS_DENIED(HttpStatus.FORBIDDEN, "You are not authorized for this payment action"),
    PAYMENT_EXCEEDS_DEBT(HttpStatus.UNPROCESSABLE_ENTITY, "Payment amount exceeds remaining eligible debt"),
    INVALID_PAYMENT_STATE(HttpStatus.CONFLICT, "Payment state transition is not permitted"),
    FRIEND_NOT_FOUND(HttpStatus.NOT_FOUND, "Friend not found"),
    INVALID_CURSOR(HttpStatus.BAD_REQUEST, "Invalid pagination cursor"),
    IDEMPOTENCY_CONFLICT(HttpStatus.CONFLICT, "Idempotency-Key was already used with a different payload"),
    VERSION_CONFLICT(HttpStatus.CONFLICT, "Resource was modified concurrently; refresh and retry"),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Validation failed for request payload"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many split requests");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    SplitErrorCode(HttpStatus httpStatus, String defaultMessage) {
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getHttpStatus() { return httpStatus; }
    public String getDefaultMessage() { return defaultMessage; }
}
