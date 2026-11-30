package com.expensio.backend.budgets.domain;

import jakarta.persistence.*;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "budget_audit_log")
public class BudgetAuditLog {

    @Id
    @GeneratedValue(strategy = GenerationType.UUID)
    private UUID id;

    @Column(name = "user_id", nullable = false, updatable = false)
    private UUID userId;

    @Column(name = "action", nullable = false, length = 64, updatable = false)
    private String action;

    @Column(name = "budget_id", updatable = false)
    private UUID budgetId;

    @Column(name = "metadata", columnDefinition = "TEXT", updatable = false)
    private String metadata;

    @Column(name = "correlation_id", length = 64, updatable = false)
    private String correlationId;

    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    public BudgetAuditLog() {
    }

    public BudgetAuditLog(UUID userId, String action, UUID budgetId, String metadata, String correlationId) {
        this.userId = userId;
        this.action = action;
        this.budgetId = budgetId;
        this.metadata = metadata;
        this.correlationId = correlationId;
    }

    @PrePersist
    public void onCreate() {
        if (this.createdAt == null) {
            this.createdAt = Instant.now();
        }
    }

    public UUID getId() {
        return id;
    }

    public UUID getUserId() {
        return userId;
    }

    public String getAction() {
        return action;
    }

    public UUID getBudgetId() {
        return budgetId;
    }

    public String getMetadata() {
        return metadata;
    }

    public String getCorrelationId() {
        return correlationId;
    }

    public Instant getCreatedAt() {
        return createdAt;
    }
}
