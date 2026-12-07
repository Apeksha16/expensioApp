package com.expensio.backend.budgets.controller;

import com.expensio.backend.budgets.domain.BudgetSource;
import com.expensio.backend.budgets.dto.*;
import com.expensio.backend.budgets.service.BudgetCarryForwardService;
import com.expensio.backend.budgets.service.BudgetCommandService;
import com.expensio.backend.budgets.service.BudgetReadService;
import com.expensio.backend.common.dto.ApiResponse;
import com.expensio.backend.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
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
    public ResponseEntity<ApiResponse<BudgetsMonthResponse>> listBudgetsForMonth(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "month", required = false) Integer month,
            @RequestParam(value = "year", required = false) Integer year) {

        return ResponseEntity.ok(ApiResponse.ok(
                "Budgets retrieved successfully",
                budgetReadService.getBudgetsForMonth(principal.getUserId(), month, year)
        ));
    }

    @GetMapping("/unallocated")
    public ResponseEntity<ApiResponse<List<UnallocatedExpenseDto>>> listUnallocated(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(value = "month", required = false) Integer month,
            @RequestParam(value = "year", required = false) Integer year,
            @RequestParam(value = "source", required = false) BudgetSource source) {

        return ResponseEntity.ok(ApiResponse.ok(
                "Unallocated expenses retrieved successfully",
                budgetReadService.listUnallocated(principal.getUserId(), month, year, source)
        ));
    }

    @GetMapping("/{budgetId}/expenses")
    public ResponseEntity<ApiResponse<List<AllocatedExpenseDto>>> listAllocated(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("budgetId") UUID budgetId) {

        return ResponseEntity.ok(ApiResponse.ok(
                "Allocated expenses retrieved successfully",
                budgetReadService.listAllocated(principal.getUserId(), budgetId)
        ));
    }

    @GetMapping("/metadata")
    public ResponseEntity<ApiResponse<BudgetMetadataResponse>> getMetadata() {
        return ResponseEntity.ok(ApiResponse.ok(
                "Budget metadata retrieved successfully",
                budgetReadService.getMetadata()
        ));
    }

    @PostMapping
    public ResponseEntity<ApiResponse<BudgetItemDto>> createBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateBudgetRequest request) {

        BudgetItemDto created = budgetCommandService.createBudget(principal.getUserId(), request);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(ApiResponse.ok("Budget created successfully", created));
    }

    @PatchMapping("/{budgetId}")
    public ResponseEntity<ApiResponse<BudgetItemDto>> updateBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("budgetId") UUID budgetId,
            @Valid @RequestBody UpdateBudgetRequest request) {

        return ResponseEntity.ok(ApiResponse.ok(
                "Budget updated successfully",
                budgetCommandService.updateBudget(principal.getUserId(), budgetId, request)
        ));
    }

    @DeleteMapping("/{budgetId}")
    public ResponseEntity<ApiResponse<Void>> deleteBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable("budgetId") UUID budgetId) {

        budgetCommandService.deleteBudget(principal.getUserId(), budgetId);
        return ResponseEntity.ok(ApiResponse.ok("Budget deleted successfully", null));
    }

    @PostMapping("/carry-forward")
    public ResponseEntity<ApiResponse<CarryForwardResponse>> carryForward(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody(required = false) CarryForwardRequest request) {

        Integer month = request != null ? request.month() : null;
        Integer year = request != null ? request.year() : null;
        return ResponseEntity.ok(ApiResponse.ok(
                "Carry forward processed",
                budgetCarryForwardService.processCarryForwardForUser(principal.getUserId(), month, year)
        ));
    }

    @PostMapping("/assign-share")
    public ResponseEntity<ApiResponse<Void>> assignShareToBudget(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody AssignExpenseShareRequest request) {
        budgetCommandService.assignParticipantShare(principal.getUserId(), request.expenseId(), request.budgetId());
        return ResponseEntity.ok(ApiResponse.ok("Expense assigned successfully", null));
    }
}
