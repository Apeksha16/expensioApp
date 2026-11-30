package com.expensio.backend.budgets.exception;

import java.util.Map;

public class BudgetApiException extends RuntimeException {

    private final BudgetErrorCode errorCode;
    private final Map<String, String> fieldErrors;

    public BudgetApiException(BudgetErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null);
    }

    public BudgetApiException(BudgetErrorCode errorCode, String message) {
        this(errorCode, message, null);
    }

    public BudgetApiException(BudgetErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        super(message != null ? message : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
    }

    public BudgetErrorCode getErrorCode() {
        return errorCode;
    }

    public Map<String, String> getFieldErrors() {
        return fieldErrors;
    }
}
