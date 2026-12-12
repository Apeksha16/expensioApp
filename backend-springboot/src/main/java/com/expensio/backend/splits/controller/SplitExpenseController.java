package com.expensio.backend.splits.controller;

import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.service.SplitExpenseService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/splits/expenses", "/v1/splits/expenses"})
public class SplitExpenseController {

    private final SplitExpenseService splitExpenseService;

    public SplitExpenseController(SplitExpenseService splitExpenseService) {
        this.splitExpenseService = splitExpenseService;
    }

    @PostMapping
    public ResponseEntity<SplitExpenseDto> createExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestHeader(value = "X-Timezone", required = false) String timeZone,
            @Valid @RequestBody CreateSplitExpenseRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(splitExpenseService.createExpense(principal.getUserId(), request, idempotencyKey, BudgetPace.parseZoneId(timeZone)));
    }

    @GetMapping
    public ResponseEntity<List<SplitExpenseDto>> listExpenses(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) UUID groupId) {
        return ResponseEntity.ok(splitExpenseService.listExpenses(principal.getUserId(), groupId));
    }

    @GetMapping("/{expenseId}")
    public ResponseEntity<SplitExpenseDto> getExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId) {
        return ResponseEntity.ok(splitExpenseService.getExpense(principal.getUserId(), expenseId));
    }

    @PutMapping("/{expenseId}")
    public ResponseEntity<SplitExpenseDto> updateExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId,
            @Valid @RequestBody UpdateSplitExpenseRequest request) {
        return ResponseEntity.ok(splitExpenseService.updateExpense(principal.getUserId(), expenseId, request));
    }

    @PostMapping("/{expenseId}/void")
    public ResponseEntity<SplitExpenseDto> voidExpense(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId,
            @RequestBody(required = false) VoidSplitExpenseRequest request) {
        return ResponseEntity.ok(splitExpenseService.voidExpense(principal.getUserId(), expenseId, request));
    }

    @PostMapping("/{expenseId}/shares/review")
    public ResponseEntity<SplitExpenseDto> reviewShare(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID expenseId,
            @Valid @RequestBody ReviewSplitShareRequest request) {
        return ResponseEntity.ok(splitExpenseService.reviewShare(principal.getUserId(), expenseId, request));
    }
}
