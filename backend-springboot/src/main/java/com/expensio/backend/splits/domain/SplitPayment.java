package com.expensio.backend.splits.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

@Entity
@Table(name = "split_payments")
public class SplitPayment {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "group_id")
    private UUID groupId;

    @Column(name = "payer_participant_id", nullable = false, updatable = false)
    private UUID payerParticipantId;

    @Column(name = "payee_participant_id", nullable = false, updatable = false)
    private UUID payeeParticipantId;

    @Column(name = "amount_minor", nullable = false)
    private Long amountMinor;

    @Column(name = "currency", nullable = false, length = 3)
    private String currency = "INR";

    @Enumerated(EnumType.STRING)
    @Column(name = "method", nullable = false, length = 20)
    private SplitPaymentMethod method;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private SplitPaymentStatus status = SplitPaymentStatus.PENDING;

    @Column(name = "recorded_by_creditor", nullable = false)
    private boolean recordedByCreditor = false;

    @Column(name = "guest_unverified", nullable = false)
    private boolean guestUnverified = false;

    @Column(name = "reverses_payment_id")
    private UUID reversesPaymentId;

    @Column(name = "proof_ref", length = 255)
    private String proofRef;

    @Column(name = "note", length = 300)
    private String note;

    @Column(name = "expires_at")
    private Instant expiresAt;

    @Column(name = "payment_date")
    private LocalDate paymentDate;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Column(name = "updated_at", nullable = false)
    private Instant updatedAt;

    public SplitPayment() {
    }

    public SplitPayment(
            UUID groupId,
            UUID payerParticipantId,
            UUID payeeParticipantId,
            Long amountMinor,
            String currency,
            SplitPaymentMethod method,
            SplitPaymentStatus status,
            boolean recordedByCreditor,
            boolean guestUnverified,
            UUID reversesPaymentId,
            String proofRef,
            String note,
            Instant expiresAt) {
        this.groupId = groupId;
        this.payerParticipantId = payerParticipantId;
        this.payeeParticipantId = payeeParticipantId;
        this.amountMinor = amountMinor;
        this.currency = currency != null ? currency : "INR";
        this.method = method;
        this.status = status != null ? status : SplitPaymentStatus.PENDING;
        this.recordedByCreditor = recordedByCreditor;
        this.guestUnverified = guestUnverified;
        this.reversesPaymentId = reversesPaymentId;
        this.proofRef = proofRef;
        this.note = note;
        this.expiresAt = expiresAt;
    }

    @PrePersist
    public void onCreate() {
        Instant now = Instant.now();
        if (createdAt == null) createdAt = now;
        if (updatedAt == null) updatedAt = now;
    }

    @PreUpdate
    public void onUpdate() {
        updatedAt = Instant.now();
    }

    public UUID getId() { return id; }
    public void setId(UUID id) { this.id = id; }
    public UUID getGroupId() { return groupId; }
    public UUID getPayerParticipantId() { return payerParticipantId; }
    public UUID getPayeeParticipantId() { return payeeParticipantId; }
    public Long getAmountMinor() { return amountMinor; }
    public String getCurrency() { return currency; }
    public SplitPaymentMethod getMethod() { return method; }
    public SplitPaymentStatus getStatus() { return status; }
    public void setStatus(SplitPaymentStatus status) { this.status = status; }
    public boolean isRecordedByCreditor() { return recordedByCreditor; }
    public boolean isGuestUnverified() { return guestUnverified; }
    public UUID getReversesPaymentId() { return reversesPaymentId; }
    public String getProofRef() { return proofRef; }
    public String getNote() { return note; }
    public Instant getExpiresAt() { return expiresAt; }
    public LocalDate getPaymentDate() { return paymentDate; }
    public void setPaymentDate(LocalDate paymentDate) { this.paymentDate = paymentDate; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}
