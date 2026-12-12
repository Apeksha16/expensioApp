package com.expensio.backend.subscriptions.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "subscription_idempotency_keys")
public class SubscriptionIdempotencyKey {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "idempotency_key", nullable = false, length = 128)
    private String idempotencyKey;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "operation", nullable = false, length = 32)
    private String operation;

    @Column(name = "request_hash", nullable = false, length = 64)
    private String requestHash;

    @Column(name = "payment_id", nullable = false)
    private UUID paymentId;

    @Column(name = "expires_at", nullable = false)
    private Instant expiresAt;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public SubscriptionIdempotencyKey() {
    }

    public SubscriptionIdempotencyKey(
            String idempotencyKey,
            UUID userId,
            String operation,
            String requestHash,
            UUID paymentId,
            Instant expiresAt) {
        this.idempotencyKey = idempotencyKey;
        this.userId = userId;
        this.operation = operation;
        this.requestHash = requestHash;
        this.paymentId = paymentId;
        this.expiresAt = expiresAt;
    }

    @PrePersist
    public void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getIdempotencyKey() { return idempotencyKey; }
    public UUID getUserId() { return userId; }
    public String getOperation() { return operation; }
    public String getRequestHash() { return requestHash; }
    public UUID getPaymentId() { return paymentId; }
    public Instant getExpiresAt() { return expiresAt; }
}
