package com.expensio.backend.expenses.exception;

import java.util.Map;

public class ExpenseApiException extends RuntimeException {

    private final ExpenseErrorCode errorCode;
    private final Map<String, String> fieldErrors;

    public ExpenseApiException(ExpenseErrorCode errorCode) {
        this(errorCode, errorCode.getDefaultMessage(), null);
    }

    public ExpenseApiException(ExpenseErrorCode errorCode, String message) {
        this(errorCode, message, null);
    }

    public ExpenseApiException(ExpenseErrorCode errorCode, String message, Map<String, String> fieldErrors) {
        super(message != null ? message : errorCode.getDefaultMessage());
        this.errorCode = errorCode;
        this.fieldErrors = fieldErrors;
    }

    public ExpenseErrorCode getErrorCode() {
        return errorCode;
    }

    public Map<String, String> getFieldErrors() {
        return fieldErrors;
    }
}
