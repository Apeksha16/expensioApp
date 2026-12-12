package com.expensio.backend.subscriptions.controller;

import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.subscriptions.dto.*;
import com.expensio.backend.subscriptions.service.SubscriptionPaymentService;
import com.expensio.backend.subscriptions.service.SubscriptionService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/subscriptions", "/api/subscriptions"})
public class SubscriptionController {

    private final SubscriptionService subscriptionService;
    private final SubscriptionPaymentService paymentService;

    public SubscriptionController(SubscriptionService subscriptionService, SubscriptionPaymentService paymentService) {
        this.subscriptionService = subscriptionService;
        this.paymentService = paymentService;
    }

    @GetMapping
    public ResponseEntity<SubscriptionsListResponse> listSubscriptions(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(subscriptionService.listSubscriptions(principal.getUserId()));
    }

    @PostMapping
    public ResponseEntity<SubscriptionItemDto> createSubscription(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody CreateSubscriptionRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(subscriptionService.createSubscription(principal.getUserId(), request));
    }

    @GetMapping("/{id}")
    public ResponseEntity<SubscriptionItemDto> getSubscription(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        return ResponseEntity.ok(subscriptionService.getSubscription(principal.getUserId(), id));
    }

    @PatchMapping("/{id}")
    public ResponseEntity<SubscriptionItemDto> updateSubscription(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @Valid @RequestBody UpdateSubscriptionRequest request) {
        return ResponseEntity.ok(subscriptionService.updateSubscription(principal.getUserId(), id, request));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteSubscription(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id) {
        subscriptionService.deleteSubscription(principal.getUserId(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/{id}/payments")
    public ResponseEntity<SubscriptionPaymentResultDto> recordPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody RecordSubscriptionPaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paymentService.recordPayment(principal.getUserId(), id, request, idempotencyKey));
    }

    @GetMapping("/{id}/payments")
    public ResponseEntity<List<SubscriptionPaymentDto>> listPayments(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        return ResponseEntity.ok(paymentService.listPayments(principal.getUserId(), id, page, size));
    }

    @PostMapping("/{id}/payments/{paymentId}/void")
    public ResponseEntity<SubscriptionPaymentResultDto> voidPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID id,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.voidPayment(principal.getUserId(), id, paymentId));
    }
}
