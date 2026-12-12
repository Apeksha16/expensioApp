package com.expensio.backend.emis.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "emi_payments")
public class EmiPayment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "emi_id", nullable = false, updatable = false)
    private UUID emiId;

    @Column(name = "installment_id", nullable = false, updatable = false)
    private UUID installmentId;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "amount_minor", nullable = false)
    private Long amountMinor;

    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method", nullable = false, length = 20)
    private EmiPaymentMethod paymentMethod;

    @Column(name = "paid_at", nullable = false)
    private Instant paidAt;

    @Column(name = "note", length = 300)
    private String note;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private EmiPaymentStatus status = EmiPaymentStatus.CONFIRMED;

    @Column(name = "reversed_at")
    private Instant reversedAt;

    @Column(name = "reversal_reason", length = 300)
    private String reversalReason;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public EmiPayment() {
    }

    public EmiPayment(
            UUID emiId,
            UUID installmentId,
            UUID userId,
            Long amountMinor,
            EmiPaymentMethod paymentMethod,
            Instant paidAt,
            String note) {
        this.emiId = emiId;
        this.installmentId = installmentId;
        this.userId = userId;
        this.amountMinor = amountMinor;
        this.paymentMethod = paymentMethod;
        this.paidAt = paidAt != null ? paidAt : Instant.now();
        this.note = note;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (paidAt == null) paidAt = now;
        if (status == null) status = EmiPaymentStatus.CONFIRMED;
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getEmiId() { return emiId; }
    public UUID getInstallmentId() { return installmentId; }
    public UUID getUserId() { return userId; }
    public Long getAmountMinor() { return amountMinor; }
    public EmiPaymentMethod getPaymentMethod() { return paymentMethod; }
    public Instant getPaidAt() { return paidAt; }
    public String getNote() { return note; }
    public EmiPaymentStatus getStatus() { return status; }
    public void setStatus(EmiPaymentStatus status) { this.status = status; }
    public Instant getReversedAt() { return reversedAt; }
    public void setReversedAt(Instant reversedAt) { this.reversedAt = reversedAt; }
    public String getReversalReason() { return reversalReason; }
    public void setReversalReason(String reversalReason) { this.reversalReason = reversalReason; }
    public Instant getCreatedAt() { return createdAt; }
}
