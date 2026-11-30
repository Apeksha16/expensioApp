package com.expensio.backend.budgets.exception;

import org.springframework.http.HttpStatus;

public enum BudgetErrorCode {
    BUDGET_NOT_FOUND(HttpStatus.NOT_FOUND, "Budget not found"),
    BUDGET_EXISTS(HttpStatus.CONFLICT, "A budget already exists for this category, source, and month"),
    INSUFFICIENT_SOURCE_FUNDS(HttpStatus.UNPROCESSABLE_ENTITY, "Amount exceeds available source funds"),
    RESERVED_CATEGORY(HttpStatus.UNPROCESSABLE_ENTITY, "The 'Others' category is reserved and system-managed"),
    INVALID_ICON(HttpStatus.UNPROCESSABLE_ENTITY, "Invalid budget icon ID"),
    INVALID_MONTH_YEAR(HttpStatus.BAD_REQUEST, "Invalid month or year"),
    VALIDATION_ERROR(HttpStatus.BAD_REQUEST, "Validation failed for request payload"),
    SOURCE_UNAVAILABLE(HttpStatus.UNPROCESSABLE_ENTITY, "Income or cash source data is not configured"),
    RATE_LIMITED(HttpStatus.TOO_MANY_REQUESTS, "Too many budget requests");

    private final HttpStatus httpStatus;
    private final String defaultMessage;

    BudgetErrorCode(HttpStatus httpStatus, String defaultMessage) {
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
