package com.expensio.backend.emis.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "emi_audit_logs")
public class EmiAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "emi_id", nullable = false)
    private UUID emiId;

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

    public EmiAuditLog() {
    }

    public EmiAuditLog(UUID emiId, UUID actorUserId, String action, String detailsJson, String correlationId) {
        this.emiId = emiId;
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
    public UUID getEmiId() { return emiId; }
    public UUID getActorUserId() { return actorUserId; }
    public String getAction() { return action; }
    public String getDetailsJson() { return detailsJson; }
    public Instant getCreatedAt() { return createdAt; }
}
