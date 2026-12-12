package com.expensio.backend.subscriptions.domain;

import com.expensio.backend.expenses.domain.PaymentMode;
import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "subscription_payments")
public class SubscriptionPayment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "subscription_id", nullable = false, updatable = false)
    private UUID subscriptionId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "billing_month", nullable = false, length = 7)
    private String billingMonth;

    @Column(name = "expense_id", nullable = false, unique = true)
    private UUID expenseId;

    @Column(name = "amount_minor", nullable = false)
    private Long amountMinor;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_mode", nullable = false, length = 20)
    private PaymentMode paymentMode;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private SubscriptionPaymentStatus status = SubscriptionPaymentStatus.CONFIRMED;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "voided_at")
    private Instant voidedAt;

    public SubscriptionPayment() {
    }

    public SubscriptionPayment(
            UUID subscriptionId,
            UUID userId,
            String billingMonth,
            UUID expenseId,
            Long amountMinor,
            PaymentMode paymentMode) {
        this.subscriptionId = subscriptionId;
        this.userId = userId;
        this.billingMonth = billingMonth;
        this.expenseId = expenseId;
        this.amountMinor = amountMinor;
        this.paymentMode = paymentMode;
    }

    @PrePersist
    public void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
        if (status == null) status = SubscriptionPaymentStatus.CONFIRMED;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getSubscriptionId() { return subscriptionId; }
    public UUID getUserId() { return userId; }
    public String getBillingMonth() { return billingMonth; }
    public UUID getExpenseId() { return expenseId; }
    public Long getAmountMinor() { return amountMinor; }
    public PaymentMode getPaymentMode() { return paymentMode; }
    public SubscriptionPaymentStatus getStatus() { return status; }
    public void setStatus(SubscriptionPaymentStatus status) { this.status = status; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getVoidedAt() { return voidedAt; }
    public void setVoidedAt(Instant voidedAt) { this.voidedAt = voidedAt; }
}
