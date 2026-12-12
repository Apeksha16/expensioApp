package com.expensio.backend.emis.controller;

import com.expensio.backend.emis.domain.EmiPlanStatus;
import com.expensio.backend.emis.dto.*;
import com.expensio.backend.emis.service.EmiPaymentService;
import com.expensio.backend.emis.service.EmiPlanService;
import com.expensio.backend.security.UserPrincipal;
import jakarta.validation.Valid;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/emis", "/v1/emis"})
public class EmiController {

    private final EmiPlanService planService;
    private final EmiPaymentService paymentService;

    public EmiController(EmiPlanService planService, EmiPaymentService paymentService) {
        this.planService = planService;
        this.paymentService = paymentService;
    }

    @PostMapping
    public ResponseEntity<EmiPlanDto> createPlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateEmiPlanRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(planService.createPlan(principal.getUserId(), request));
    }

    @GetMapping
    public ResponseEntity<List<EmiPlanDto>> listPlans(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) EmiPlanStatus status) {
        return ResponseEntity.ok(planService.listPlans(principal.getUserId(), status));
    }

    @GetMapping("/summary")
    public ResponseEntity<EmiSummaryResponse> getSummary(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String month) {
        return ResponseEntity.ok(planService.getSummary(principal.getUserId(), month));
    }

    @GetMapping("/due")
    public ResponseEntity<List<EmiInstallmentDto>> getDueInstallments(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
            @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return ResponseEntity.ok(planService.getDueInstallments(principal.getUserId(), from, to));
    }

    @GetMapping("/{id}")
    public ResponseEntity<EmiPlanDto> getPlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        return ResponseEntity.ok(planService.getPlan(principal.getUserId(), id));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<EmiPlanDto> updatePlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateEmiPlanRequest request) {
        return ResponseEntity.ok(planService.updatePlan(principal.getUserId(), id, request));
    }

    @PostMapping("/{id}/archive")
    public ResponseEntity<EmiPlanDto> archivePlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        return ResponseEntity.ok(planService.archivePlan(principal.getUserId(), id));
    }

    @PostMapping("/{id}/restore")
    public ResponseEntity<EmiPlanDto> restorePlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        return ResponseEntity.ok(planService.restorePlan(principal.getUserId(), id));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deletePlan(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        planService.deletePlan(principal.getUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/{id}/installments")
    public ResponseEntity<List<EmiInstallmentDto>> getInstallments(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        return ResponseEntity.ok(paymentService.getInstallments(principal.getUserId(), id));
    }

    @PostMapping("/{id}/installments/{installmentId}/payments")
    public ResponseEntity<EmiPaymentResultDto> recordPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @PathVariable UUID installmentId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody RecordEmiPaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paymentService.recordPayment(principal.getUserId(), id, installmentId, request, idempotencyKey));
    }

    @GetMapping("/{id}/payments")
    public ResponseEntity<List<EmiPaymentDto>> listPayments(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(paymentService.listPayments(principal.getUserId(), id, page, size));
    }

    @PostMapping("/{id}/payments/{paymentId}/reverse")
    public ResponseEntity<EmiPaymentResultDto> reversePayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @PathVariable UUID paymentId,
            @RequestBody(required = false) ReverseEmiPaymentRequest request) {
        return ResponseEntity.ok(paymentService.reversePayment(principal.getUserId(), id, paymentId, request));
    }
}
