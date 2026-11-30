package com.expensio.backend.expenses.exception;

import org.springframework.http.HttpStatus;

public enum ExpenseErrorCode {
    EXPENSE_NOT_FOUND(HttpStatus.NOT_FOUND, "Expense not found"),
    EXPENSE_NOT_OWNER(HttpStatus.FORBIDDEN, "Only the expense creator can modify or delete this expense"),
    EXPENSE_ACCESS_DENIED(HttpStatus.FORBIDDEN, "You do not have access to this expense"),
    INVALID_CATEGORY(HttpStatus.UNPROCESSABLE_ENTITY, "Category does not belong to your budgets"),
    FUTURE_DATE_NOT_ALLOWED(HttpStatus.UNPROCESSABLE_ENTITY, "Expense date cannot be in the future"),
    INVALID_MONTH_YEAR(HttpStatus.BAD_REQUEST, "Invalid month parameter; expected YYYY-MM"),
    INVALID_CURSOR(HttpStatus.BAD_REQUEST, "Invalid pagination cursor"),
    INVALID_PARTICIPANT(HttpStatus.UNPROCESSABLE_ENTITY, "All split participants must be accepted contacts"),
    DUPLICATE_PARTICIPANT(HttpStatus.UNPROCESSABLE_ENTITY, "Duplicate participants are not allowed in a split"),
    CREATOR_MUST_BE_PARTICIPANT(HttpStatus.UNPROCESSABLE_ENTITY, "Creator must be included in split participants"),
    SPLIT_TOTAL_MISMATCH(HttpStatus.UNPROCESSABLE_ENTITY, "Split shares must sum exactly to the expense amount"),
    EXPENSE_HAS_SETTLEMENTS(HttpStatus.CONFLICT, "Expense cannot be modified or deleted because one or more shares are settled"),
    VERSION_CONFLICT(HttpStatus.CONFLICT, "Expense was modified concurrently; refresh and retry"),
    IDEMPOTENCY_CONFLICT(HttpStatus.CONFLICT, "Idempotency-Key was already used with a different request payload"),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Validation failed for request payload"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many expense requests");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    ExpenseErrorCode(HttpStatus httpStatus, String defaultMessage) {
        this.httpStatus = httpStatus;
        this.defaultMessage = defaultMessage;
    }

    public HttpStatus getHttpStatus() {
        return httpStatus;
    }

    public String getDefaultMessage() {
        return defaultMessage;
    }
}
