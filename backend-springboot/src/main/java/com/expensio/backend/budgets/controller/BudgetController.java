package com.expensio.backend.budgets.controller;

import com.expensio.backend.budgets.dto.*;
import com.expensio.backend.budgets.service.BudgetCarryForwardService;
import com.expensio.backend.budgets.service.BudgetCommandService;
import com.expensio.backend.budgets.service.BudgetReadService;
import com.expensio.backend.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.UUID;

@RestController
@RequestMapping("/api/v1/budgets")
public class BudgetController {

    private final BudgetReadService budgetReadService;
    private final BudgetCommandService budgetCommandService;
    private final BudgetCarryForwardService budgetCarryForwardService;

    public BudgetController(BudgetReadService budgetReadService, BudgetCommandService budgetCommandService) {
        this(budgetReadService, budgetCommandService, null);
    }

    @Autowired
    public BudgetController(
            BudgetReadService budgetReadService,
            BudgetCommandService budgetCommandService,
            BudgetCarryForwardService budgetCarryForwardService) {
        this.budgetReadService = budgetReadService;
        this.budgetCommandService = budgetCommandService;
        this.budgetCarryForwardService = budgetCarryForwardService;
    }

    @GetMapping
    public ResponseEntity<BudgetsMonthResponse> listBudgetsForMonth(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "month", required = false) Integer month,
            @RequestParam(value = "year", required = false) Integer year) {

        return ResponseEntity.ok(budgetReadService.getBudgetsForMonth(principal.getUserId(), month, year));
    }

    @GetMapping("/metadata")
    public ResponseEntity<BudgetMetadataResponse> getMetadata() {
        return ResponseEntity.ok(budgetReadService.getMetadata());
    }

    @PostMapping
    public ResponseEntity<BudgetItemDto> createBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateBudgetRequest request) {

        BudgetItemDto created = budgetCommandService.createBudget(principal.getUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED).body(created);
    }

    @PatchMapping("/{budgetId}")
    public ResponseEntity<BudgetItemDto> updateBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("budgetId") UUID budgetId,
            @Valid @RequestBody UpdateBudgetRequest request) {

        return ResponseEntity.ok(budgetCommandService.updateBudget(principal.getUserId(), budgetId, request));
    }

    @DeleteMapping("/{budgetId}")
    public ResponseEntity<Void> deleteBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("budgetId") UUID budgetId) {

        budgetCommandService.deleteBudget(principal.getUserId(), budgetId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/carry-forward")
    public ResponseEntity<CarryForwardResponse> carryForward(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody(required = false) CarryForwardRequest request) {

        Integer month = request != null ? request.month() : null;
        Integer year = request != null ? request.year() : null;
        return ResponseEntity.ok(budgetCarryForwardService.processCarryForwardForUser(
                principal.getUserId(), month, year));
    }

    @PostMapping("/assign-share")
    public ResponseEntity<Void> assignShareToBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody AssignExpenseShareRequest request) {
        budgetCommandService.assignParticipantShare(principal.getUserId(), request.expenseId(), request.budgetId());
        return ResponseEntity.noContent().build();
    }
}
