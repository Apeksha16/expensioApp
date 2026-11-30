package com.expensio.backend.splits.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "split_audit_logs")
public class SplitAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "aggregate_type", nullable = false, length = 32)
    private String aggregateType;

    @Column(name = "aggregate_id", nullable = false)
    private UUID aggregateId;

    @Column(name = "actor_user_id", nullable = false)
    private UUID actorUserId;

    @Column(name = "action", nullable = false, length = 64)
    private String action;

    @Column(name = "details_json", columnDefinition = "TEXT")
    private String detailsJson;

    @Column(name = "correlation_id", length = 64)
    private String correlationId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public SplitAuditLog() {
    }

    public SplitAuditLog(String aggregateType, UUID aggregateId, UUID actorUserId, String action, String detailsJson, String correlationId) {
        this.aggregateType = aggregateType;
        this.aggregateId = aggregateId;
        this.actorUserId = actorUserId;
        this.action = action;
        this.detailsJson = detailsJson;
        this.correlationId = correlationId;
    }

    @PrePersist
    public void onCreate() {
        if (createdAt == null) createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getAggregateType() { return aggregateType; }
    public UUID getAggregateId() { return aggregateId; }
    public UUID getActorUserId() { return actorUserId; }
    public String getAction() { return action; }
    public String getDetailsJson() { return detailsJson; }
    public String getCorrelationId() { return correlationId; }
    public Instant getCreatedAt() { return createdAt; }
}
