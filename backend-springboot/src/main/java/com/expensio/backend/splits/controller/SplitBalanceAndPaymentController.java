package com.expensio.backend.splits.controller;

import com.expensio.backend.budgets.policy.BudgetPace;
import com.expensio.backend.security.UserPrincipal;
import com.expensio.backend.splits.dto.*;
import com.expensio.backend.splits.service.SplitBalanceService;
import com.expensio.backend.splits.service.SplitFriendService;
import com.expensio.backend.splits.service.SplitPaymentService;
import jakarta.validation.Valid;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping({"/api/v1/splits", "/v1/splits"})
public class SplitBalanceAndPaymentController {

    private final SplitBalanceService balanceService;
    private final SplitPaymentService paymentService;
    private final SplitFriendService splitFriendService;

    public SplitBalanceAndPaymentController(SplitBalanceService balanceService, SplitPaymentService paymentService) {
        this(balanceService, paymentService, null);
    }

    @Autowired
    public SplitBalanceAndPaymentController(
            SplitBalanceService balanceService,
            SplitPaymentService paymentService,
            SplitFriendService splitFriendService) {
        this.balanceService = balanceService;
        this.paymentService = paymentService;
        this.splitFriendService = splitFriendService;
    }

    @GetMapping("/balances")
    public ResponseEntity<SplitBalancesSummaryResponse> getBalances(@AuthenticationPrincipal UserPrincipal principal) {
        return ResponseEntity.ok(balanceService.getBalances(principal.getUserId()));
    }

    @GetMapping("/balances/people/{participantId}")
    public ResponseEntity<PersonBalanceDto> getPersonBalance(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID participantId) {
        return ResponseEntity.ok(balanceService.getPersonBalance(principal.getUserId(), participantId));
    }

    @GetMapping("/balances/groups/{groupId}")
    public ResponseEntity<GroupBalanceSummaryDto> getGroupBalance(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID groupId) {
        return ResponseEntity.ok(balanceService.getGroupBalance(principal.getUserId(), groupId));
    }

    @PostMapping("/payments")
    public ResponseEntity<SplitPaymentDto> createPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @Valid @RequestBody CreateSplitPaymentRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paymentService.createPayment(principal.getUserId(), request, idempotencyKey));
    }

    @PostMapping("/payments/{paymentId}/confirm")
    public ResponseEntity<SplitPaymentDto> confirmPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.confirmPayment(principal.getUserId(), paymentId));
    }

    @PostMapping("/payments/{paymentId}/dispute")
    public ResponseEntity<SplitPaymentDto> disputePayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.disputePayment(principal.getUserId(), paymentId));
    }

    @PostMapping("/payments/{paymentId}/cancel")
    public ResponseEntity<SplitPaymentDto> cancelPayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.cancelPayment(principal.getUserId(), paymentId));
    }

    @PostMapping("/payments/{paymentId}/reverse")
    public ResponseEntity<SplitPaymentDto> reversePayment(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.reversePayment(principal.getUserId(), paymentId));
    }

    @PostMapping("/forgive")
    public ResponseEntity<SplitPaymentDto> forgiveDebt(
            @AuthenticationPrincipal UserPrincipal principal,
            @Valid @RequestBody ForgiveDebtRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paymentService.forgiveDebt(principal.getUserId(), request));
    }

    @GetMapping("/friends/{friendId}")
    public ResponseEntity<FriendDetailResponse> getFriendDetail(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID friendId) {
        return ResponseEntity.ok(splitFriendService.getFriendDetail(principal.getUserId(), friendId));
    }

    @GetMapping("/friends/{friendId}/history")
    public ResponseEntity<FriendHistoryPageDto> getFriendHistory(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID friendId,
            @RequestParam(required = false) String cursor,
            @RequestParam(required = false) Integer limit) {
        return ResponseEntity.ok(splitFriendService.getFriendHistory(principal.getUserId(), friendId, cursor, limit));
    }

    @PostMapping("/friends/{friendId}/settle")
    public ResponseEntity<SplitPaymentDto> settleWithFriend(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID friendId,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKey,
            @RequestHeader(value = "X-Timezone", required = false) String timeZone,
            @Valid @RequestBody FriendSettleUpRequest request) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(paymentService.settleWithFriend(principal.getUserId(), friendId, request, idempotencyKey, BudgetPace.parseZoneId(timeZone)));
    }

    @PostMapping("/payments/{paymentId}/undo")
    public ResponseEntity<SplitPaymentDto> undoSettlement(
            @AuthenticationPrincipal UserPrincipal principal,
            @PathVariable UUID paymentId) {
        return ResponseEntity.ok(paymentService.undoSettlement(principal.getUserId(), paymentId));
    }

    @GetMapping("/activity")
    public ResponseEntity<List<SplitActivityItemDto>> getActivity(
            @AuthenticationPrincipal UserPrincipal principal,
            @RequestParam(required = false) String action,
            @RequestParam(defaultValue = "20") int limit) {
        return ResponseEntity.ok(paymentService.getActivity(principal.getUserId(), action, limit));
    }
}
