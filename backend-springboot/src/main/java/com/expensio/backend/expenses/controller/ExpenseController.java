package com.expensio.backend.expenses.controller;

import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.expenses.dto.*;
import com.expensio.backend.expenses.service.ExpenseCommandService;
import com.expensio.backend.expenses.service.ExpenseReadService;
import com.expensio.backend.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping({"/v1/expenses", "/api/v1/expenses"})
public class ExpenseController {

    private final ExpenseReadService expenseReadService;
    private final ExpenseCommandService expenseCommandService;

    public ExpenseController(ExpenseReadService expenseReadService) {
        this(expenseReadService, null);
    }

    @Autowired
    public ExpenseController(ExpenseReadService expenseReadService, ExpenseCommandService expenseCommandService) {
        this.expenseReadService = expenseReadService;
        this.expenseCommandService = expenseCommandService;
    }

    @GetMapping
    public ResponseEntity<ExpenseListResponse> listExpenses(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String month,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok(expenseReadService.listExpenses(principal.getUserId(), month, cursor, limit));
    }

    @GetMapping("/summary")
    public ResponseEntity<ExpenseSummaryResponse> getSummary(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(expenseReadService.getMonthlySummary(principal.getUserId(), month));
    }

    @GetMapping("/categories")
    public ResponseEntity<ExpenseCategoriesResponse> getCategories(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestHeader(value = "X-Timezone", required = false) String timeZone,
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(expenseReadService.getCategories(principal.getUserId(), month, BudgetPace.parseZoneId(timeZone)));
    }

    @GetMapping("/config")
    public ResponseEntity<ExpenseConfigResponse> getConfig() {
        return ResponseEntity.ok(expenseReadService.getConfig());
    }

    @GetMapping("/{expenseId}")
    public ResponseEntity<ExpenseItemDto> getExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId) {
        return ResponseEntity.ok(expenseReadService.getExpense(principal.getUserId(), expenseId));
    }

    @PostMapping
    public ResponseEntity<ExpenseItemDto> createExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestHeader(value = "X-Timezone", required = false) String timeZone,
            @Valid @RequestBody CreateExpenseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(expenseCommandService.createExpense(principal.getUserId(), request, idempotencyKey, BudgetPace.parseZoneId(timeZone)));
    }

    @PutMapping("/{expenseId}")
    public ResponseEntity<ExpenseItemDto> updateExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId,
            @RequestHeader(value = "X-Timezone", required = false) String timeZone,
            @Valid @RequestBody UpdateExpenseRequest request) {
        return ResponseEntity.ok(expenseCommandService.updateExpense(principal.getUserId(), expenseId, request, BudgetPace.parseZoneId(timeZone)));
    }

    @DeleteMapping("/{expenseId}")
    public ResponseEntity<Void> deleteExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId) {
        expenseCommandService.deleteExpense(principal.getUserId(), expenseId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{expenseId}/restore")
    public ResponseEntity<Void> restoreExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId) {
        expenseCommandService.restoreExpense(principal.getUserId(), expenseId);
        return ResponseEntity.noContent().build();
    }
}
